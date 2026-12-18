{
  description = "shadcn/ui chat-first Desk UI for Jobshop";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAllSystems (pkgs: rec {
        desk-ui = pkgs.callPackage ./nix/desk-ui.nix { };
        default = desk-ui;
      });

      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [ pkgs.nodejs ];
        };
      });

      formatter = forAllSystems (pkgs: pkgs.nixfmt);
    };
}
