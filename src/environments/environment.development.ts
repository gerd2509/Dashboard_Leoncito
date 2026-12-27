// Desarrollo (se usa con `ng serve`). Apunta al backend local.
export const environment = {
  production: false,
  // Servicio UNIFICADO local (docker compose / node server.js) en :3000, con prefijos.
  apiBase: 'http://127.0.0.1:3000/sheets',
  // Microservicio de cruces/limpieza (limpieza-sedes) — NO unificado. Vacío = navegador.
  cruceBase: 'http://127.0.0.1:4002',
  ventasBase: 'http://127.0.0.1:3000/ventas',
  gestionBase: 'http://127.0.0.1:3000/gestion',
  aulaBase: 'http://127.0.0.1:3000/aula',
  generacionBase: 'http://127.0.0.1:3000/generacion',
};
