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

  npmDepsHash = "sha256-9+l4sBt/ax4eU8SkYO/+bhu5xZsZ3wwcSv3NqKTN6R4=";

  installPhase = ''
    runHook preInstall
    cp -r dist "$out"
    runHook postInstall
  '';
}
