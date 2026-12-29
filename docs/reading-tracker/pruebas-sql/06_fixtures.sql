-- Datos de prueba ANTES de migration_12 (incluye una lectura "vieja").
-- uA / uB = dos usuarios distintos. Perfiles, libros y lecturas de cada uno.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'a@test'),
  ('b0000000-0000-0000-0000-000000000001', 'b@test');

insert into perfiles (id, user_id, nombre) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000001', 'Yo'),
  ('a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-000000000001', 'Mamá'),
  ('b0000000-0000-0000-0000-0000000000a1', 'b0000000-0000-0000-0000-000000000001', 'Otro');

insert into libros (id, user_id, titulo, paginas) values
  ('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000001', 'A1 (300 págs)', 300),
  ('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-000000000001', 'A2 (sin páginas)', null),
  ('a0000000-0000-0000-0000-0000000000b3', 'a0000000-0000-0000-0000-000000000001', 'A3 (100 págs)', 100),
  ('a0000000-0000-0000-0000-0000000000b4', 'a0000000-0000-0000-0000-000000000001', 'A4 (200 págs)', 200),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-000000000001', 'B1', 150);

-- Lectura "vieja": solo libro + perfil + puntuación, como el modelo anterior.
insert into lecturas (id, user_id, libro_id, perfil_id, fecha_lectura, puntuacion, resena) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000b3', 'a0000000-0000-0000-0000-0000000000a1',
   '2026-01-01', 4.5, 'Muy bueno');
