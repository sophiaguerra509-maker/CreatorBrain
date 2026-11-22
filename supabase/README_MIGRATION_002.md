# Migración correctiva 002

Esta migración ajusta el esquema SQL para que:

- Los Punch Cards solo acepten `circle` como forma de perforación.
- La vista `public_creator_profiles` use los permisos RLS de `profiles`.
- Los favoritos solo puedan crearse/consultarse si el hook es público y visible o pertenece a la propia cuenta.

## Aplicación

En Supabase abre SQL Editor y ejecuta `002_creatorbrain_security_and_constraints.sql` después de 001. Continúa con 003, 004, 005 y 006 en ese orden, siguiendo `supabase/README_MIGRATIONS.md`.

Es una migración correctiva; no elimina tablas ni filas. La integración Node/Auth/PostgREST ya está implementada en el proyecto; falta aplicar estas migraciones en el Supabase real y validar con dos cuentas.
