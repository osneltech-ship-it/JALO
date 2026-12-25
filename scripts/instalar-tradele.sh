#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"/..
echo 'TRADELE 22 · Usar el paquete TRADELE-22 para preparar y publicar. Este comando sólo lee las fechas.'
node scripts/tradele-original.mjs "$HOME/clave-tradele.json" --fechas
