BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE public.redocx_sync_operation_v1 (
    id uuid PRIMARY KEY,
    feature text NOT NULL CHECK (feature IN (
        'batch/convert', 'batch/explain', 'batch/generate-answers', 'batch/generate-questions',
        'batch/grammar-correct', 'batch/pdf/compress', 'batch/pdf/lock', 'batch/summarize',
        'batch/transcribe', 'batch/translate', 'compliance', 'compliance/preview',
        'compliance/set', 'convert', 'data-mask', 'data-mask/review',
        'explain', 'generate-answers', 'generate-questions', 'grammar-correct',
        'pdf/combine', 'pdf/compress', 'pdf/edit', 'pdf/lock',
        'pdf/split', 'redact', 'redact/review', 'structured-extraction',
        'structured-extraction/review', 'summarize', 'text-to-speech', 'transcribe',
        'translate'
    )),
    plan text NOT NULL CHECK (plan IN ('anonymous','free','personal','business','enterprise')),
    state text NOT NULL DEFAULT 'started' CHECK (state IN ('started','response_complete','response_incomplete','application_error')),
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz,
    http_status smallint CHECK (http_status BETWEEN 100 AND 599),
    duration_ms integer CHECK (duration_ms >= 0),
    observed_clean integer CHECK (observed_clean BETWEEN 0 AND 10000),
    observed_detected integer CHECK (observed_detected BETWEEN 0 AND 10000),
    observed_uninspectable integer CHECK (observed_uninspectable BETWEEN 0 AND 10000),
    CHECK ((state='started' AND finished_at IS NULL AND http_status IS NULL AND duration_ms IS NULL
             AND observed_clean IS NULL AND observed_detected IS NULL AND observed_uninspectable IS NULL)
        OR (state<>'started' AND finished_at IS NOT NULL AND duration_ms IS NOT NULL
             AND observed_clean IS NOT NULL AND observed_detected IS NOT NULL AND observed_uninspectable IS NOT NULL)),
    CHECK (state <> 'response_complete' OR http_status IS NOT NULL)
);
CREATE INDEX redocx_sync_operation_age_v1 ON public.redocx_sync_operation_v1(started_at,id);
REVOKE ALL ON public.redocx_sync_operation_v1 FROM PUBLIC;
COMMIT;
