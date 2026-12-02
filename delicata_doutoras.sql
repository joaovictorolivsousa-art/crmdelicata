-- Doutoras da Delicata (pode rodar mais de uma vez; não duplica)

-- 1) A Dentista é a Dra. Raquel: o profissional-modelo ("Dentista (Dona)", "Dentista (Proprietária)"...)
--    vira ela. Se a Dra. Raquel já existir, consultas e bloqueios passam para ela e o modelo é removido.
do $$
declare r uuid; d uuid;
begin
  select id into r from public.professionals where lower(nome) = 'dra. raquel' limit 1;
  for d in select id from public.professionals where nome ilike 'Dentista%' loop
    if r is null then
      update public.professionals set nome = 'Dra. Raquel', especialidade = 'Periodontia' where id = d returning id into r;
    else
      update public.appointments set professional_id = r where professional_id = d;
      if to_regclass('public.agenda_blocks') is not null then
        update public.agenda_blocks set professional_id = r where professional_id = d;
      end if;
      delete from public.professionals where id = d;
    end if;
  end loop;
end $$;

-- 2) Cadastra as demais (e a Raquel, se ainda não existir)
insert into public.professionals (nome, especialidade)
select v.nome, v.especialidade
from (values
  ('Dra. Lohanne',        'Bucomaxilofacial'),
  ('Dra. Cristiane Gomes','Endodontia'),
  ('Dra. Fabiana',        'Odontopediatria'),
  ('Dra. Graziele',       'Implantodontia'),
  ('Dra. Raquel',         'Periodontia'),
  ('Dra. Mara',           'Ortodontia')
) as v(nome, especialidade)
where not exists (select 1 from public.professionals p where lower(p.nome) = lower(v.nome));
