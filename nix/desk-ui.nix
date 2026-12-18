{
  lib,
  buildNpmPackage,
}:

buildNpmPackage {
  pname = "jobshop-ui-shadcn";
  version = "0.1.0";

  src = lib.fileset.toSource {
    root = ./..;
    fileset = lib.fileset.unions [
      ../package.json
      ../package-lock.json
      ../index.html
      ../tsconfig.json
      ../vite.config.ts
      ../components.json
      ../public
      ../src
    ];
  };

  npmDepsHash = "sha256-HLf2lbwWQdcNlAZnJWzmjisy3Ca6m6DKkmJwiHegdu0=";

  installPhase = ''
    runHook preInstall
    cp -r dist "$out"
    runHook postInstall
  '';
}
