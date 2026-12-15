CREATE OR REPLACE FUNCTION public.valid_merchant_image_paths(_paths text[])
RETURNS TABLE(path text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT name FROM storage.objects WHERE bucket_id='merchant-images' AND name=ANY(_paths) AND split_part(name,'/',1)=auth.uid()::text AND public.is_approved(auth.uid()) AND created_at > now()-interval '45 days' $$;
REVOKE ALL ON FUNCTION public.valid_merchant_image_paths(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valid_merchant_image_paths(text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.expired_merchant_image_paths()
RETURNS TABLE(path text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT name FROM storage.objects WHERE bucket_id='merchant-images' AND created_at <= now()-interval '45 days' ORDER BY created_at,id LIMIT 100 $$;
REVOKE ALL ON FUNCTION public.expired_merchant_image_paths() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expired_merchant_image_paths() TO service_role;

CREATE OR REPLACE FUNCTION public.strip_expired_merchant_images()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$ BEGIN
IF jsonb_typeof(NEW.data->'images')='array' THEN
NEW.data := jsonb_set(NEW.data,'{images}',COALESCE((SELECT jsonb_agg(image ORDER BY ord) FROM jsonb_array_elements(NEW.data->'images') WITH ORDINALITY AS a(image,ord)
WHERE NOT (jsonb_typeof(image)='string' AND left(image#>>'{}',3)='sb:') OR EXISTS (SELECT 1 FROM storage.objects s WHERE s.bucket_id='merchant-images' AND s.name=substring(image#>>'{}' FROM 4) AND split_part(s.name,'/',1)=NEW.user_id::text AND s.created_at > now()-interval '45 days')),'[]'::jsonb));
END IF;
RETURN NEW;
END $$;
CREATE TRIGGER orders_strip_expired_images BEFORE INSERT OR UPDATE OF data ON public.orders FOR EACH ROW EXECUTE FUNCTION public.strip_expired_merchant_images();
CREATE TRIGGER shipments_strip_expired_images BEFORE INSERT OR UPDATE OF data ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.strip_expired_merchant_images();

CREATE INDEX orders_image_refs_idx ON public.orders USING gin ((data->'images'));
CREATE INDEX shipments_image_refs_idx ON public.shipments USING gin ((data->'images'));
CREATE OR REPLACE FUNCTION public.prune_expired_merchant_images(_paths text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$ DECLARE p text; BEGIN
FOREACH p IN ARRAY _paths LOOP
IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='merchant-images' AND name=p AND created_at <= now()-interval '45 days') THEN
UPDATE public.orders SET data=jsonb_set(data,'{images}',COALESCE((SELECT jsonb_agg(image ORDER BY ord) FROM jsonb_array_elements(data->'images') WITH ORDINALITY a(image,ord) WHERE image<>to_jsonb('sb:'||p)),'[]'::jsonb)),updated_at=now() WHERE (data->'images') @> jsonb_build_array('sb:'||p);
UPDATE public.shipments SET data=jsonb_set(data,'{images}',COALESCE((SELECT jsonb_agg(image ORDER BY ord) FROM jsonb_array_elements(data->'images') WITH ORDINALITY a(image,ord) WHERE image<>to_jsonb('sb:'||p)),'[]'::jsonb)),updated_at=now() WHERE (data->'images') @> jsonb_build_array('sb:'||p);
END IF;
END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.prune_expired_merchant_images(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_expired_merchant_images(text[]) TO service_role;
REVOKE ALL ON FUNCTION public.strip_expired_merchant_images() FROM PUBLIC, anon, authenticated;