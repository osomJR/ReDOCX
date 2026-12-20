"""Readiness probe for an isolated worker subprocess. Never submit, claim or delete."""
import json
import os
import sys
from urllib.parse import urlsplit


def emit(event, **details):
    print(json.dumps({"event": event, **details}), flush=True)


def probe():
    stage = "imports"
    try:
        from backend.job_store import features, check_config, one
        from backend import railway_direct_upload as staging
        from backend.job_api import contract
        from backend.rate_limiter.shared import _build_redis_client
        from backend import scanner_client

        stage = "queue_configuration"
        check_config()
        stage = "claim_permission"
        if not one("""SELECT 1 AS ok WHERE has_function_privilege(
                'public.redocx_claim_v2(uuid,text[],integer)','EXECUTE')"""):
            raise RuntimeError()
        stage = "bucket_configuration"
        for suffix in ("ENDPOINT", "NAME", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"):
            name = "RAILWAY_UPLOAD_BUCKET_" + suffix
            val = os.getenv(name, "")
            if not val or val.strip() != val or "${{" in val:
                emit("worker_preflight_failed", stage=stage, setting=name)
                return 1
        endpoint = urlsplit(os.environ["RAILWAY_UPLOAD_BUCKET_ENDPOINT"])
        if (not endpoint.hostname or endpoint.scheme != "https" or endpoint.username is not None
                or endpoint.password is not None or endpoint.query or endpoint.fragment):
            raise ValueError()
        if os.getenv("RAILWAY_UPLOAD_BUCKET_ADDRESSING_STYLE", "virtual") not in ("virtual", "path"):
            emit("worker_preflight_failed", stage=stage, setting="RAILWAY_UPLOAD_BUCKET_ADDRESSING_STYLE")
            return 1
        stage = "bucket_client"
        staging.storage()
        stage = "route_import"
        from backend.routes.route_v1 import WorkflowRouter  # noqa: F401
        from backend.src.storage.artifacts import DEFAULT_RETENTION_MINUTES  # noqa: F401

        for feature in features():
            stage = "route_contract"
            try:
                contract(feature)
            except Exception:
                emit("worker_preflight_failed", stage=stage, feature=feature)
                return 1
        stage = "rate_limit_redis"
        redis = _build_redis_client()
        if redis is None:
            raise RuntimeError()
        try:
            if not redis.ping():
                raise RuntimeError()
        finally:
            redis.close()
        stage = "scanner_readiness"
        scanner_client.ready()
        emit("worker_preflight_passed", feature_count=len(features()))
        return 0
    except Exception:
        emit("worker_preflight_failed", stage=stage)
        return 1


if __name__ == "__main__":
    sys.exit(probe())
