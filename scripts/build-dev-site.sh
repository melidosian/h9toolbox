#!/usr/bin/env bash
set -euo pipefail

bash scripts/build-site.sh

# Old modem-update links now go to App Manager.
rm -f dist/aprs-update/{index.html,aprs.css,aprs.js,protocol.mjs,APRS-1.0.15-rx15-rxff.bin}
printf '/aprs-update /apps/?setup=aprs 302\n/aprs-update/ /apps/?setup=aprs 302\n' > dist/_redirects

# Keep v0.1.5 and its catalog available by explicit selection.
dev_release=firmware-research/module-loader/smartbeacon-release
cp "$dev_release"/{SHA256SUMS,h9-toolbox-aprs-scheduler.bin,h9-toolbox-aprs-stage.bin,h9-toolbox-dev-apps.bin} dist/firmware-update/dev/
rm -f dist/firmware-update/smartbeacon/index.html
sed -e 's|data-next-firmware |data-next-firmware data-legacy-dev-firmware |' \
  dist/firmware-update/index.html > dist/firmware-update/index.html.tmp
mv dist/firmware-update/index.html.tmp dist/firmware-update/index.html

test -s dist/apps/catalog/smartbeacon/catalog.json
sed -e 's|data-next-catalog |data-next-catalog data-legacy-dev-catalog |' \
  dist/apps/index.html > dist/apps/index.html.tmp
mv dist/apps/index.html.tmp dist/apps/index.html

# Keep development URLs out of search results while allowing crawlers to see the header.
printf '/*\n  X-Robots-Tag: noindex\n/dev-build.txt\n  Cache-Control: no-store\n' > dist/_headers
printf 'User-agent: *\nAllow: /\n' > dist/robots.txt
rm -f dist/sitemap.xml

commit_sha=${CF_PAGES_COMMIT_SHA:-$(git rev-parse HEAD)}
printf 'dev %s\n' "${commit_sha}" > dist/dev-build.txt
