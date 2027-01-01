-- Rebrand CyyRells -> Cyyrell and rename category labels for storefront sections.
update public.settings
set value = replace(replace(value, 'CyyRells', 'Cyyrell'), 'cyyrells', 'cyyrell')
where value ilike '%cyyrells%';

update public.categories set name = 'Role' where slug = 'account';
update public.categories set name = 'Global Sender' where slug = 'lainnya';
