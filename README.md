# Bolsillo (GestorGastos)

App web de finanzas personales con Supabase (HTML + CSS + JS, sin build).

## Probar en local

Sirve la carpeta con cualquier servidor estático (el login con Google no funciona abriendo el archivo con file://):

    npx serve .   # o: python -m http.server 5500

## Supabase

- Authentication → URL Configuration: agrega tu URL (p. ej. http://localhost:5500) a *Redirect URLs*.
- Authentication → Providers → Google: actívalo con tu Client ID y Secret.
- Las tablas (perfiles, categorias, transacciones, presupuestos, metas) ya tienen RLS.
