// Comprueba que la versión de Node tenga binarios precompilados para better-sqlite3.
// Se ejecuta antes de `npm run dev` y `npm start`. Funciona igual en macOS y Windows.
const [major, minor] = process.versions.node.split('.').map(Number);
const ok = (major === 22 && minor >= 12) || major === 23 || major === 24;
if (!ok) {
  console.error(
    `\n[MyWorkflow] Node ${process.versions.node} no es compatible.\n` +
      'Instala Node 24 LTS (recomendado) o Node 22 LTS desde https://nodejs.org y vuelve a ejecutar `npm install`.\n'
  );
  process.exit(1);
}
