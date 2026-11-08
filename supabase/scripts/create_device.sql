-- =============================================================================
-- Cadastra a placa e gera o token dela.
-- Rode UMA vez no SQL Editor do Supabase.
-- O token aparece SOMENTE no resultado desta consulta: copie para o
-- menuconfig do firmware (Porta Inteligente → Token do dispositivo).
-- No banco fica apenas o hash SHA-256.
-- =============================================================================

with token as (
  select encode(extensions.gen_random_bytes(32), 'hex') as t
), dev as (
  insert into public.devices (name, location)
  values ('Porta principal', 'UNIVASF')
  returning id
), cred as (
  insert into public.device_credentials (device_id, token_hash)
  select dev.id, encode(extensions.digest(token.t, 'sha256'), 'hex')
  from dev, token
  returning device_id
)
select cred.device_id, token.t as device_token
from cred, token;

-- -----------------------------------------------------------------------------
-- Precisa trocar o token (vazou, perdeu)? Rode isto e atualize o firmware:
-- -----------------------------------------------------------------------------
-- with token as (select encode(extensions.gen_random_bytes(32), 'hex') as t)
-- update public.device_credentials
--    set token_hash = encode(extensions.digest((select t from token), 'sha256'), 'hex')
--  where device_id = '<DEVICE_ID>'
-- returning device_id, (select t from token) as device_token;
