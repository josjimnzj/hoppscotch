# Compila solo el frontend web (etapa fe_builder de prod.Dockerfile) y lo empaqueta
# en una imagen mínima que render/Dockerfile copia sobre la imagen oficial.
# Uso: docker buildx bake -f render/web/docker-bake.hcl web

variable "WEB_IMAGE" {
  default = "ghcr.io/josjimnzj/hoppscotch-web"
}

variable "TAG" {
  default = "dev"
}

target "fe" {
  context    = "."
  dockerfile = "prod.Dockerfile"
  target     = "fe_builder"
  platforms  = ["linux/amd64"]
}

target "web" {
  context    = "render/web"
  dockerfile = "Dockerfile"
  contexts = {
    fe = "target:fe"
  }
  platforms = ["linux/amd64"]
  tags      = ["${WEB_IMAGE}:${TAG}", "${WEB_IMAGE}:latest"]
  labels = {
    "org.opencontainers.image.source" = "https://github.com/josjimnzj/hoppscotch"
    "org.opencontainers.image.description" = "Hoppscotch selfhost-web dist (overlay para render/Dockerfile)"
  }
}
