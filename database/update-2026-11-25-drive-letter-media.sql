-- Add letters and dashboard marketing media to the EXISTING private Drive-copy queue.
-- No credentials, no bucket creation, no changes to existing data or access rules.
CREATE OR REPLACE FUNCTION public.queue_new_uploaded_files() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE added integer;
BEGIN
 INSERT INTO public.uploaded_files(bucket,object_path,section,file_name,file_type,size_bytes,uploaded_at)
 SELECT o.bucket_id,o.name,
 CASE o.bucket_id WHEN 'customer-reports' THEN 'Customer reports' WHEN 'request-files' THEN 'Request attachments' WHEN 'hr-resumes' THEN 'HR resumes'
 WHEN 'venture-docs' THEN 'Business funding documents' WHEN 'finance-proofs' THEN 'Finance proofs' WHEN 'crm-docs' THEN 'CRM documents' WHEN 'manpower-files' THEN 'Manpower files'
 WHEN 'marketing-assets' THEN 'Dashboard images and videos' WHEN 'letter-gard-files' THEN 'Letter Gard' WHEN 'registration-documents' THEN 'Registration documents' WHEN 'volunteer-photos' THEN 'Volunteer images' END,
 regexp_replace(o.name,'^.*/',''),coalesce(o.metadata->>'mimetype',''),coalesce(nullif(o.metadata->>'size','')::bigint,0),coalesce(o.updated_at,o.created_at,now())
 FROM storage.objects o WHERE o.bucket_id IN ('customer-reports','request-files','hr-resumes','venture-docs','finance-proofs','crm-docs','manpower-files','marketing-assets','letter-gard-files','registration-documents','volunteer-photos')
 AND o.name NOT LIKE '%.emptyFolderPlaceholder'
 ON CONFLICT(bucket,object_path) DO UPDATE SET uploaded_at=excluded.uploaded_at,size_bytes=excluded.size_bytes,file_type=excluded.file_type,status='waiting',attempts=0,last_error='',drive_file_id=null,drive_link=null,copied_at=null
 WHERE uploaded_files.uploaded_at<excluded.uploaded_at;
 GET DIAGNOSTICS added=ROW_COUNT;
 RETURN added;
END $$;
REVOKE ALL ON FUNCTION public.queue_new_uploaded_files() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_new_uploaded_files() TO service_role;
