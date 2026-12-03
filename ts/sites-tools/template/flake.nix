{
  inputs = {
    v_flakes.url = "github:valeratrades/v_flakes?ref=v1.6";
    # sites_tools at the tag of the @evinvest/sites-tools version in
    # package-lock.json — mkLanding refuses a mismatch.
    sites_tools.url = "github:EV-Service-Arb/sites_tools?ref=@evinvest/sites-tools-v0.34.2";
    sites_tools.inputs.v_flakes.follows = "v_flakes";
  };

  outputs = { self, v_flakes, sites_tools }:
    v_flakes.flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import v_flakes.default_nixpkgs { inherit system; };
        sitePort = "59082";
        pname = "brand-landing";
        landing = sites_tools.lib.mkLanding {
          inherit pkgs v_flakes sitePort pname;
          root = ./.;
          e2ePort = "59089";
          # sites_panel's live data and the conductor's lead ingest, addressed by devops.
          connected = true;
          # every key of its k8s Secret the server reads
          secretEnv = {
            LEAD_WEBHOOK_KEY_ID = "required";
            LEAD_WEBHOOK_SECRET = "required";
            SMTP_URL = "optional";
            SMS_TOKEN = "optional";
          };
          buildFiles = [
            "package.json"
            "package-lock.json"
            "app"
            "src"
            "assets"
            "next.config.ts"
            "tsconfig.json"
            "postcss.config.mjs"
            "proxy.ts"
            "instrumentation.ts"
          ];
          prodEnv = import ./deploy/config.nix { port = sitePort; };
          requiredFiles = [ "assets/fonts/Inter-Regular.ttf" ];
          smoke = {
            page = "/fr";
            og = "/og?l=paris";
            quote = { location = "paris"; subject = "standard"; locality = "75011"; mobile = "0612345678"; };
          };
        };
        # `nix run .#test` and errors.yml / warnings.yml, written by the dev shell
        github = v_flakes.github {
          inherit pkgs pname;
          inherit (landing) js;
          enable = true;
          jobs.errors.default = true;
          jobs.errors.augment = with landing.particles; [ e2e-typecheck e2e checks container-smoke ];
          jobs.warnings.default = true;
          jobs.warnings.augment = [ landing.particles.npm-audit ];
        };
        # v_flakes' own hook scripts run on cargo, which `combine` puts on PATH
        combined = v_flakes.utils.combine { rust = v_flakes.rs.default_nightly system; modules = [ github landing.js ]; };
      in
      {
        inherit (landing) packages checks apps containers;
        devShells.default = landing.devShell.overrideAttrs (old: {
          shellHook = (old.shellHook or "") + combined.shellHook;
          nativeBuildInputs = (old.nativeBuildInputs or [ ]) ++ combined.enabledPackages;
        });
      }
    );
}
