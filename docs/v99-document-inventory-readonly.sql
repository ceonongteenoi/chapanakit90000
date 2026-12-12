-- V99 legacy document inventory
-- READ ONLY: aggregate counts only. Do not add raw object keys, KV keys, token values,
-- file names, member details, or storage paths to the result set.
-- Run in SQL Editor against the target project after reviewing this file.
WITH legacy_token_occurrences AS (
  SELECT m.token_parts[1] AS token
  FROM public.kv AS k
  CROSS JOIN LATERAL regexp_matches(k.data::text, '@@(b:[0-9a-z]+)', 'g') AS m(token_parts)
),
legacy_tokens AS (
  SELECT DISTINCT token, replace(token, ':', '/') AS object_name
  FROM legacy_token_occurrences
),
document_path_groups AS (
  SELECT storage_bucket, storage_path, count(*) AS row_count
  FROM public.v67_documents
  GROUP BY storage_bucket, storage_path
),
document_stats AS (
  SELECT
    count(*) AS document_rows,
    count(*) FILTER (WHERE storage_bucket = 'docs') AS docs_bucket_rows,
    count(*) FILTER (WHERE nullif(storage_path, '') IS NOT NULL) AS rows_with_path,
    count(*) FILTER (WHERE member_id IS NULL AND application_id IS NULL AND claim_id IS NULL) AS rows_without_parent,
    (SELECT count(*) FROM document_path_groups WHERE row_count > 1) AS duplicate_path_groups,
    count(*) FILTER (
      WHERE storage_bucket = 'docs'
        AND EXISTS (SELECT 1 FROM storage.objects o
                    WHERE o.bucket_id = 'docs' AND o.name = v67_documents.storage_path)
    ) AS rows_with_existing_object
  FROM public.v67_documents
),
object_stats AS (
  SELECT
    count(*) AS docs_object_count,
    count(*) FILTER (
      WHERE EXISTS (SELECT 1 FROM public.v67_documents d
                    WHERE d.storage_bucket = 'docs' AND d.storage_path = storage.objects.name)
    ) AS objects_mapped_to_document,
    count(*) FILTER (
      WHERE EXISTS (SELECT 1 FROM legacy_tokens t WHERE t.object_name = storage.objects.name)
    ) AS objects_mapped_to_legacy_token,
    count(*) FILTER (
      WHERE NOT EXISTS (SELECT 1 FROM public.v67_documents d
                        WHERE d.storage_bucket = 'docs' AND d.storage_path = storage.objects.name)
        AND NOT EXISTS (SELECT 1 FROM legacy_tokens t WHERE t.object_name = storage.objects.name)
    ) AS objects_unmapped_to_either
  FROM storage.objects
  WHERE bucket_id = 'docs'
),
legacy_stats AS (
  SELECT
    (SELECT count(*) FROM legacy_token_occurrences) AS token_occurrences,
    count(*) AS unique_tokens,
    count(*) FILTER (WHERE o.name IS NOT NULL) AS tokens_with_existing_object
  FROM legacy_tokens t
  LEFT JOIN storage.objects o ON o.bucket_id = 'docs' AND o.name = t.object_name
),
kv_stats AS (
  SELECT count(*) AS kv_rows FROM public.kv
)
SELECT
  kv_stats.kv_rows,
  legacy_stats.token_occurrences,
  legacy_stats.unique_tokens,
  legacy_stats.tokens_with_existing_object,
  legacy_stats.unique_tokens - legacy_stats.tokens_with_existing_object AS tokens_missing_objects,
  document_stats.document_rows,
  document_stats.docs_bucket_rows,
  document_stats.rows_with_path,
  document_stats.rows_without_parent,
  document_stats.duplicate_path_groups,
  document_stats.rows_with_existing_object,
  object_stats.docs_object_count,
  object_stats.objects_mapped_to_document,
  object_stats.objects_mapped_to_legacy_token,
  object_stats.objects_unmapped_to_either
FROM kv_stats, legacy_stats, document_stats, object_stats;
