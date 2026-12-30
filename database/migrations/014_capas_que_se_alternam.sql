-- Várias capas na home, que se alternam, e recorte próprio para o celular.
--
-- Só acrescenta: a versão anterior do site continua funcionando com o banco
-- depois desta migration. Por isso ela roda ANTES de publicar o código novo.

-- A capa era uma só, garantida por um índice único em na_capa. Agora na_capa
-- diz quem participa do rodízio e capa_posicao, em que ordem.
DROP INDEX IF EXISTS collections_uma_capa;
ALTER TABLE collections ADD COLUMN IF NOT EXISTS capa_posicao INTEGER NOT NULL DEFAULT 0;

-- A capa do computador é deitada e a do celular é em pé: um recorte só não
-- serve às duas. Vazio usa a foto_capa, como era.
ALTER TABLE collections ADD COLUMN IF NOT EXISTS foto_capa_celular TEXT;
