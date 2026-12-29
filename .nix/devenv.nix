{ pkgs, ... }:

{
  languages = {
    javascript = {
      enable = true;
      package = pkgs.nodejs_latest;
      pnpm = {
        enable = true;
        install.enable = false;
        package = pkgs.pnpm;
      };
    };
    typescript.enable = true;
  };

  enterShell = ''
    echo " ▸ devenv online"
    echo "   node $(node --version)  ·  pnpm $(pnpm --version)"
  '';
}
