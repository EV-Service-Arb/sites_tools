{
  inputs = {
    v_flakes.url = "github:valeratrades/v_flakes?ref=v1.6";
  };

  outputs = { self, v_flakes }:
    let
      inherit (v_flakes) flake-utils pre-commit-hooks;
    in
    flake-utils.lib.eachDefaultSystem
      (
        system:
        let
          pkgs = import v_flakes.default_nixpkgs { inherit system; };
          rust = v_flakes.rs.default_nightly system;

          pname = "sites_tools";

          pre-commit-check = pre-commit-hooks.lib.${system}.run (v_flakes.files.preCommit { inherit pkgs; });

          # `node:sqlite` without a flag needs >= 22.13 (the lead store); the brands' node
          js = v_flakes.js { inherit pkgs; packages = [ "ts/*" ]; rootDir = ./.; node = pkgs.nodejs_22; };

          oldestSupportedVersion = "nightly-2026-06-29";

          github = v_flakes.github {
            inherit pkgs pname;
            inherit js;
            enable = true;
            jobs.errors.default = true;
            jobs.errors.augment = [
              sitesToolsPack
              { name = "sites-tools-visual"; program = sites-tools-visual-app; }
              { name = "checks"; builds = checks; }
            ] ++ pkgs.lib.optional pkgs.stdenv.hostPlatform.isLinux (mkLandingFixture.particles.container-smoke // { name = "mk-landing-smoke"; });
            jobs.warnings.default = true;
            jobs.warnings.exclude = [ "code-duplication" ];
            # dictionaries, one per language over one shape
            jobs.warnings.augment = [{ name = "code-duplication"; args.excludePatterns = [ "**/*-text.ts" "ts/sites-tools/template/src/entities/content/model/{fr,en}.ts" ]; }];
            gitignore.extra = ''
              ## Node / TypeScript
              **/node_modules
              **/dist/
              **/*.tsbuildinfo
              ## LLMs
              AGENTS.md
              CLAUDE.md
              .claude/
            '';
            lfs = false;
            npmRelease = {
              scope = "evinvest";
              packagesDir = "ts";
            };
            visualBaselines = {
              dir = "ts/sites-tools/test/visual/__screenshots__";
              render = "visual-render";
              paths = [ "ts/sites-tools/**" "flake.nix" "flake.lock" ];
            };
          };

          readme = v_flakes.readme-fw {
            inherit pkgs pname;
            defaults = true;
            inherit oldestSupportedVersion;
            rootDir = ./.;
            badges = [ "msrv" ];
          };

          combined = v_flakes.utils.combine { inherit rust; modules = [ github readme js ]; };

          # `nix run .#publish -- <major|minor|patch>`: bump `@evinvest/sites-tools`,
          # move the template onto it, tag; the pushed tag is what CI publishes.
          publish = pkgs.writeShellApplication {
            name = "publish";
            runtimeInputs = [ rust pkgs.nodejs pkgs.git pkgs.treefmt pkgs.nixpkgs-fmt ];
            text = ''
              cd "$(git rev-parse --show-toplevel)"
              exec cargo -Zscript -q scripts/publish.rs "$@"
            '';
          };

          mkLandingFixture = import ./nix/mk-landing.nix {
            inherit pkgs v_flakes;
            root = ./nix/mk-landing-fixture;
            pname = "mk-landing-fixture";
            sitePort = "59099";
            e2ePort = "59098"; # it has no e2e
            connected = true;
            secretEnv = { LEAD_WEBHOOK_KEY_ID = "required"; LEAD_WEBHOOK_SECRET = "required"; };
            buildFiles = [ "package.json" "package-lock.json" "build.mjs" ];
            requiredFiles = [ "assets/fonts/Display.ttf" ];
            prodEnv = {
              LEADS_DB_PATH = "/data/leads.db";
              NODE_ENV = "production";
              HOSTNAME = "0.0.0.0";
              PORT = "59099";
            };
            smoke = {
              page = "/fr";
              og = "/og";
              quote = { location = "paris"; subject = "standard"; locality = "75011"; mobile = "0612345678"; };
            };
            containerAttr = ".#mk-landing-fixture-container";
            # The stand-in builds no landing, so it locks no sites-tools.
            checkSitesToolsVersion = false;
            # A package the registry does not have (its `resolved` 404s), served
            # from a vendored tarball — how a brand builds before a release.
            packageSourceOverrides."node_modules/fixture-vendored" = ./nix/mk-landing-fixture/vendor/fixture-vendored-1.0.0.tgz;
          };

          # `ts/sites-tools` as it ships: the tarball's contents, then `template/` built against it as a
          # brand would (`next build`, its tests, the budget, a live server, its e2e). One particle: both pack,
          # and a pack rebuilds dist/.
          sitesToolsPack = {
            name = "sites-tools-pack";
            program = pkgs.writeShellApplication {
              name = "sites-tools-pack";
              runtimeInputs = [ js.nodejs pkgs.git ];
              runtimeEnv = {
                PLAYWRIGHT_NODE_MODULES = "${pkgs.playwright-test}/lib/node_modules";
                PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
                PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
              };
              text = ''
                cd "$(git rev-parse --show-toplevel)/ts/sites-tools"
                [ -d node_modules ] || npm ci
                node scripts/verify-pack.mjs
                exec node scripts/check-template.mjs --e2e
              '';
            };
          };

          # `lib.mkLanding` against a stand-in brand: the hermetic npm build from
          # its lockfile, the standalone install checks, the size gate, and on
          # Linux the image (its smoke is a particle).
          checks = {
            mk-landing-site = mkLandingFixture.checks.site;
            mk-landing-budget = mkLandingFixture.checks.bundle-budget;
          }
          // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            mk-landing-container = mkLandingFixture.packages.container;
          };

          # ── Visual regression (ts/sites-tools/test/visual) ─────────────────────
          # Every input the render reads is pinned here; the suite compares byte
          # for byte, so an unpinned input is a baseline that moves under whoever
          # runs next.
          visual =
            let
              fonts = pkgs.google-fonts.override { fonts = [ "Inter" "PlayfairDisplay" ]; };
            in
            rec {
              # Not `makeFontsConf`: it includes /etc/fonts/conf.d, putting the host's fonts back in scope.
              fontsConf = pkgs.writeText "sites-tools-visual-fonts.conf" ''
                <?xml version="1.0"?>
                <!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
                <fontconfig>
                  <dir>${fonts}/share/fonts</dir>
                  <cachedir prefix="xdg">fontconfig</cachedir>
                </fontconfig>
              '';

              # Served out of dist/ as `tailwind.js`: the snapshot derivation builds without network.
              tailwind = pkgs.fetchurl {
                url = "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.1.14/dist/index.global.js";
                hash = "sha256-A4qFxQabLpAsXaQEn91022pgUy99EQcn+kWhVrYQ64U=";
              };

              nodeModules = "${pkgs.playwright-test}/lib/node_modules";

              env = {
                FONTCONFIG_FILE = "${fontsConf}";
                PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
                PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
                TAILWIND_BROWSER_JS = "${tailwind}";
              };
            };

          # The render is OS-sensitive, so capture is always a *-linux derivation.
          linuxSystem = builtins.replaceStrings [ "darwin" ] [ "linux" ] system;

          sitesToolsSnapshotsFrom =
            dist:
            pkgs.runCommand "sites-tools-visual-snapshots"
              (
                visual.env
                // {
                  nativeBuildInputs = [ pkgs.playwright-test pkgs.python3 ];
                }
              )
              ''
                mkdir -p "$out" "$NIX_BUILD_TOP/run"
                cd "$NIX_BUILD_TOP/run"
                cp -r ${dist} dist
                cp ${./ts/sites-tools/test/visual/gallery.spec.ts} gallery.spec.ts
                cp ${./ts/sites-tools/test/visual/playwright.config.ts} playwright.config.ts
                cp ${./ts/sites-tools/test/visual/package.json} package.json
                ln -s ${visual.nodeModules} node_modules
                export HOME="$NIX_BUILD_TOP" SITES_TOOLS_SNAPSHOT_OUT="$out"
                playwright test
              '';

          # Set by `sites-tools-visual` below, via `nix store add-path`.
          sitesToolsDistPath = builtins.getEnv "SITES_TOOLS_VISUAL_DIST";

          sites-tools-visual-app = pkgs.writeShellApplication {
            name = "sites-tools-visual";
            runtimeInputs = [ pkgs.nodejs pkgs.git pkgs.diffutils ];
            text = ''
              cd "$(git rev-parse --show-toplevel)/ts/sites-tools"
              shots=test/visual/__screenshots__
              [ -d node_modules ] || npm ci --ignore-scripts
              SITES_TOOLS_VISUAL_OUT="$PWD/test/visual/dist" npx vitest run test/visual/gallery.node.test.tsx
              cp ${visual.tailwind} test/visual/dist/tailwind.js

              dist=$(nix store add-path test/visual/dist --name sites-tools-visual-dist)
              out=$(SITES_TOOLS_VISUAL_DIST="$dist" nix build --impure --no-link --print-out-paths \
                ".#packages.${linuxSystem}.sites-tools-visual-snapshots")

              if [ "''${1-}" = "--update" ]; then
                rm -f "$shots"/*.png
                install -m644 "$out"/*.png "$shots"/
                echo "sites-tools baselines updated from $out"
              else
                diff -rq --exclude=README.md "$out" "$shots"
              fi
            '';
          };
        in
        {
          apps.help = {
            type = "app";
            program = "${pkgs.writeShellScriptBin "help" ''
              cat <<'EOF'
              ${pname} — Service-Arb landing machinery: @evinvest/sites-tools, lib.mkLanding

              Commands:
                nix develop                              dev shell (node, playwright, pre-commit)
                nix run .#test [-- --help]               the checks (v_flakes particles), in parallel
                nix run .#publish -- <major|minor|patch> bump + tag @evinvest/sites-tools (CI publishes the tag)
                nix run .#sites-tools-visual [-- --update]  visual regression of the sites-tools widget gallery
                nix run .#mk-landing-smoke               smoke the mk-landing fixture container (linux + docker)

              Docs: README.md, docs/ARCHITECTURE.md, ts/sites-tools/README.md
              EOF
            ''}/bin/help";
          };

          apps.publish = {
            type = "app";
            program = "${publish}/bin/publish";
          };

          apps.sites-tools-visual = {
            type = "app";
            program = "${sites-tools-visual-app}/bin/sites-tools-visual";
          };

          apps.visual-render = {
            type = "app";
            program = "${pkgs.writeShellApplication {
              name = "visual-render";
              text = ''exec ${sites-tools-visual-app}/bin/sites-tools-visual --update'';
            }}/bin/visual-render";
          };

          inherit checks;

          packages.mk-landing-fixture-container = mkLandingFixture.packages.container or mkLandingFixture.site;
          apps.mk-landing-smoke = mkLandingFixture.apps.container-smoke;

          packages.sites-tools-visual-snapshots =
            if sitesToolsDistPath == "" then
              pkgs.runCommand "sites-tools-visual-snapshots-no-dist" { } ''
                echo "SITES_TOOLS_VISUAL_DIST is unset — this is built through \`nix run .#sites-tools-visual\`." >&2
                exit 1
              ''
            else
              sitesToolsSnapshotsFrom (builtins.storePath sitesToolsDistPath);

          devShells.default =
            with pkgs;
            mkShell {
              shellHook =
                pre-commit-check.shellHook
                + combined.shellHook
                + ''
                  cp -f ${(v_flakes.files.treefmt) { inherit pkgs; }} ./.treefmt.toml
                '';

              packages = [
                nodejs
                playwright-driver.browsers
                playwright-test
              ]
              ++ pre-commit-check.enabledPackages
              ++ combined.enabledPackages;

              env = visual.env;
            };
        }
      )
    // {
      # `sites_tools.lib.mkLanding { pkgs; root = ./.; pname; sitePort; buildFiles; … }`
      # — the shared flake of every landing. See nix/mk-landing.nix.
      lib.mkLanding = import ./nix/mk-landing.nix;
    };
}
