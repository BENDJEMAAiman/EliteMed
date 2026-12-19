-- The three sample testimonials added by 20261218000200 were placeholders, not real students.
delete from public.testimonials
where (author_name, quote) in (
  ('Yasmine B.', 'Les arbres de décision en cardiologie et pneumologie ont rendu les révisions beaucoup plus structurées pour l’examen de fin d’année.'),
  ('Amine K.', 'Ce que j’ai le plus apprécié, c’est la clarté des explications. Les corrigés détaillés m’ont permis d’aborder les épreuves théoriques avec confiance.'),
  ('Douaa B.', 'Un tutorat sérieux et bien pensé : des cours clairs, des annales corrigées et un contenu validé qui fait gagner un temps précieux.')
);
