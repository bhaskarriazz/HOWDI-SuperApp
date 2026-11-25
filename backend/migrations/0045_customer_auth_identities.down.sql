-- Refuse destructive rollback once a provider identity has been linked.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM customer_auth_identities LIMIT 1) THEN
    RAISE EXCEPTION 'Refusing to drop customer_auth_identities while linked identities exist';
  END IF;
END
$$;

DROP TABLE customer_auth_identities;
