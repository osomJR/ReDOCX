from __future__ import annotations

"""FastAPI dependency bridge for feature-based rate limiting.

The tier/wrapper structure remains unchanged:
- anonymous users -> anonymous light/heavy wrappers
- authenticated free users -> authenticated-free light/heavy wrappers
- paid users -> Personal/Business/Enterprise guards

Paid guards now add high-watermark throughput, AI fair-use and concurrency safety
rails while preserving unlimited normal document operations.
"""

from collections.abc import Callable, Iterator
from fastapi import Depends, HTTPException, Request, Response

from backend.auth0_dependencies import AuthenticatedUser, get_current_user, get_current_user_optional
from backend.batch_processing import (
    BATCH_UPLOAD_LIMITS_BY_PLAN,
    BatchUploadEntitlementError,
    require_paid_batch_plan,
)
from backend.subscriptions import UserEntitlement, get_user_entitlement
from backend.src.schema import FeatureType
from backend.rate_limiter.anonymous.light import rate_limit_anonymous_light
from backend.rate_limiter.anonymous.heavy import rate_limit_anonymous_heavy
from backend.rate_limiter.authenticated_free.light import rate_limit_authenticated_free_light
from backend.rate_limiter.authenticated_free.heavy import rate_limit_authenticated_free_heavy
from backend.rate_limiter.authenticated_paid.personal import rate_limit_authenticated_paid_personal
from backend.rate_limiter.authenticated_paid.business import rate_limit_authenticated_paid_business
from backend.rate_limiter.authenticated_paid.enterprise import rate_limit_authenticated_paid_enterprise
from backend.rate_limiter.shared import (
    LIGHT_FEATURES,
    HEAVY_FEATURES,
    PDF_TOOL_FEATURES,
    PaidLease,
    get_shared_rate_limiter,
)


def _is_supported_feature(feature: FeatureType) -> bool:
    return feature in LIGHT_FEATURES or feature in HEAVY_FEATURES


def _apply_anonymous_limit(request: Request, response: Response, feature: FeatureType) -> None:
    if feature in LIGHT_FEATURES:
        rate_limit_anonymous_light(request=request, response=response, feature=feature)
        return
    rate_limit_anonymous_heavy(request=request, response=response, feature=feature)


def _apply_authenticated_free_limit(
    request: Request,
    response: Response,
    *,
    user_id: str,
    feature: FeatureType,
) -> None:
    if feature in LIGHT_FEATURES:
        rate_limit_authenticated_free_light(
            request=request,
            response=response,
            user_id=user_id,
            feature=feature,
        )
        return
    rate_limit_authenticated_free_heavy(
        request=request,
        response=response,
        user_id=user_id,
        feature=feature,
    )


def _paid_scope_id(entitlement: UserEntitlement, user_id: str) -> str:
    organization_id = getattr(entitlement, "organization_id", None)
    return (f"org:{organization_id}"
            if organization_id and entitlement.plan in {"business", "enterprise"}
            else f"user:{user_id}")


def charge_validated_external_workload(entitlement: UserEntitlement, feature: FeatureType, units: int, *, pending_buckets=()) -> None:
    """Use the same trusted entitlement and scope as the request's guard."""
    get_shared_rate_limiter().charge_authenticated_external(
        user_id=entitlement.user_id,
        scope_id=_paid_scope_id(entitlement, entitlement.user_id),
        plan=entitlement.plan if entitlement.is_paid else "free",
        account_count=entitlement.account_count,
        feature=feature,
        units=units,
        pending_buckets=pending_buckets,
    )


def charge_request_external_workload(http_request: Request, feature: FeatureType, units: int) -> None:
    """Charge once using the verified request context set by the existing guard."""
    if not getattr(http_request.state, "redocx_defer_external", False):
        raise RuntimeError("Provider usage admission requires a deferred feature guard.")
    entitlement = http_request.state.redocx_usage_entitlement
    pending = getattr(http_request.state, "redocx_pending_free_buckets", ())
    if entitlement is not None:
        charge_validated_external_workload(entitlement, feature, units, pending_buckets=pending)
    else:
        get_shared_rate_limiter().charge_anonymous_external(
            identity=http_request.state.redocx_free_usage_identity,
            feature=feature, units=units, pending_buckets=pending,
        )


def charge_validated_processing(request, *, http_request: Request | None = None,
                                entitlement: UserEntitlement | None = None) -> None:
    from backend.rate_limiter.shared import PAID_AI_CREDIT_COST, external_workload_units
    if request.action not in PAID_AI_CREDIT_COST:
        return
    units = external_workload_units(request.action, request.input, request.payload)
    if http_request is not None:
        charge_request_external_workload(http_request, request.action, units)
    elif entitlement is not None and entitlement.is_paid:
        charge_validated_external_workload(entitlement, request.action, units)
    else:
        raise RuntimeError("Missing verified provider usage context.")


def _apply_authenticated_paid_guard(
    request: Request,
    *,
    user_id: str,
    scope_id: str,
    feature: FeatureType,
    plan: str,
    account_count: int,
) -> PaidLease | None:
    if plan == "personal":
        return rate_limit_authenticated_paid_personal(
            request=request,
            user_id=user_id,
            scope_id=scope_id,
            feature=feature,
            account_count=account_count,
        )
    if plan == "business":
        return rate_limit_authenticated_paid_business(
            request=request,
            user_id=user_id,
            scope_id=scope_id,
            feature=feature,
            account_count=account_count,
        )
    if plan == "enterprise":
        return rate_limit_authenticated_paid_enterprise(
            request=request,
            user_id=user_id,
            scope_id=scope_id,
            feature=feature,
            account_count=account_count,
        )
    raise ValueError(f"Unsupported paid subscription plan for rate limiting: {plan}")


def rate_limit_for_feature(
    feature: FeatureType, *, paid_batch: bool = False, defer_external: bool = False,
) -> Callable[..., Iterator[UserEntitlement | None]]:
    """Apply feature guards; paid batches also receive the verified entitlement.

    Paid-only routes opt in explicitly. Vault and single-file routes retain
    their existing rate-limit and entitlement behavior.
    """
    auth_dependency = get_current_user if paid_batch else get_current_user_optional

    def dependency(
        request: Request,
        response: Response,
        current_user: AuthenticatedUser | None = Depends(auth_dependency),
    ) -> Iterator[UserEntitlement | None]:
        if not _is_supported_feature(feature):
            raise ValueError(f"Unsupported feature for rate limiting: {feature}")

        paid_lease: PaidLease | None = None
        entitlement: UserEntitlement | None = None
        request_path = str(getattr(request.url, "path", "") or "")
        is_batch_request = "/batch/" in request_path
        is_single_conversion = feature == FeatureType.convert and not is_batch_request
        is_single_pdf_tool = feature in PDF_TOOL_FEATURES and not is_batch_request
        # Reject non-entitled batches before consuming free workflow credits.
        if paid_batch:
            if current_user is None:
                raise HTTPException(status_code=401, detail={"error": "authorization_required"})
            entitlement = get_user_entitlement(current_user.user_id)
            try:
                require_paid_batch_plan(entitlement)
            except BatchUploadEntitlementError as exc:
                raise HTTPException(
                    status_code=exc.status_code,
                    detail={"error": exc.error_code, "message": str(exc),
                            "limits": BATCH_UPLOAD_LIMITS_BY_PLAN},
                ) from exc

        request.state.redocx_defer_external = defer_external or paid_batch
        limiter = get_shared_rate_limiter()

        if current_user is None:
            if is_single_conversion:
                limiter.enforce_anonymous_unmetered_document_feature(
                    request=request,
                    response=response,
                )
            elif is_single_pdf_tool:
                limiter.enforce_anonymous_pdf_tool_trial(
                    request=request,
                    response=response,
                )
            else:
                _apply_anonymous_limit(request=request, response=response, feature=feature)
        else:
            if entitlement is None:
                entitlement = get_user_entitlement(current_user.user_id)
            if entitlement.is_paid:
                # Business/Enterprise safety rails are pooled per organization;
                # Personal remains scoped to the individual user.
                scope_id = _paid_scope_id(entitlement, current_user.user_id)
                paid_lease = _apply_authenticated_paid_guard(
                    request=request,
                    user_id=current_user.user_id,
                    scope_id=scope_id,
                    feature=feature,
                    plan=entitlement.plan,
                    account_count=entitlement.account_count,
                )
            elif is_single_conversion:
                limiter.enforce_authenticated_free_unmetered_document_feature(
                    request=request,
                    response=response,
                    user_id=current_user.user_id,
                )
            elif is_single_pdf_tool:
                limiter.enforce_authenticated_free_pdf_tool_window(
                    request=request,
                    response=response,
                    user_id=current_user.user_id,
                )
            else:
                _apply_authenticated_free_limit(
                    request=request,
                    response=response,
                    user_id=current_user.user_id,
                    feature=feature,
                )

        try:
            # Operational observation only, after the existing trusted guards.
            from backend.sync_processing_ledger import guard_passed
            plan = ("anonymous" if current_user is None else
                    entitlement.plan if entitlement is not None and entitlement.is_paid else "free")
            request.state.redocx_usage_entitlement = entitlement
            guard_passed(request, plan)
            yield entitlement if paid_batch else None
        finally:
            if paid_lease is not None:
                get_shared_rate_limiter().release_paid_lease(paid_lease)

    dependency.redocx_feature = feature
    dependency.redocx_batch = paid_batch
    return dependency


__all__ = ["rate_limit_for_feature", "charge_validated_external_workload", "charge_request_external_workload", "charge_validated_processing"]
