-- Seed APEX_User (safe for SQL Editor). Requires APEX_User + APEX_Role already created.
insert into public."APEX_User" (
  id, created_at, update_at, name, team, color, email, create_by, update_by,
  user_role, location, image, full_name, position, manager_id, level, layout, password
) values
  ('05e971b3-d39f-4643-ad45-591021dca9dd'::uuid, '2007-08-27T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Phu Nguyen', null, null, 'phu@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('1b1c0859-deeb-428d-a4be-489430465572'::uuid, '2010-01-01T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Rocco Carinci', null, null, 'rocco@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('242f6328-b2f3-420a-a7ab-6ab4b3543b4e'::uuid, '2014-03-28T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Sean Ngo', null, null, 'sean@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('2de27120-4234-49a7-8d76-367931d5cb7b'::uuid, '2013-05-06T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Charbel Nasr', null, null, 'charbel@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('3f28b536-1230-473e-846f-81f425d7fc16'::uuid, '2010-01-01T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Spiros Konnas', null, null, 'spiros@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('48761082-ac60-45a9-a28c-2c101095ad31'::uuid, '2001-07-30T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Harry Lambis', null, null, 'harry@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('4dbed32b-755a-4641-93e7-b6d936144a71'::uuid, '2012-03-06T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Chris Iannuzzi', null, null, 'chris@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('5b45fef1-d928-4a71-a846-14b930e3fa7a'::uuid, '2025-11-12T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Jessica Mitchell', null, null, 'jessica@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('694a50ed-7f21-4d3a-b56a-f8e616e5208f'::uuid, '2021-10-01T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Jin Liang', null, null, 'jin@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('76d18bf8-90cc-481b-a79f-dcecd641d4fa'::uuid, '2024-09-02T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Joseph Presti', null, null, 'joseph@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('8726280a-e60f-4ad1-b0f6-d71e2bc4a75f'::uuid, '2022-06-01T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Amalan Thavarajah', null, null, 'amalan@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('a970c0ef-592a-497b-9e5c-7bdf54ee7998'::uuid, '2022-03-01T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Ellen Jessop', null, null, 'accounts@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('aa40bd74-c7e0-4459-a264-12d615cb94d5'::uuid, '2023-06-05T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Mervin Huynh', null, null, 'mervin@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('b220681b-2465-4ea7-9086-9bd2adc68fae'::uuid, '2023-05-26T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Danial Malekian', null, null, 'danial@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('b89c8360-e0e3-4a75-8ee9-b82e62d1c041'::uuid, '2025-10-15T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Steven Peka', null, null, 'steven@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('c317088c-0f0e-4982-812a-183760dfc626'::uuid, '2011-08-08T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Yung Li', null, null, 'yung@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('cb1f7386-0525-4304-af24-36845d6fccba'::uuid, '2021-06-15T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Glenn Boyd', null, null, 'glenn@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('dd833546-2635-427f-a523-1d15278d4e70'::uuid, '2025-06-02T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Rayan Jayatilake', null, null, 'rayan@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('ddf9c2f1-15cf-4880-8903-f06f6508bed3'::uuid, '2025-11-12T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Matthew Willis', null, null, 'matthew@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('f5b17b24-9ed3-4b02-80f7-73e0b9cce1d4'::uuid, '2026-01-19T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Michael Rogers-Frassoni', null, null, 'michael.rogers@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('f7314101-2740-4e8b-b432-50947bbebce1'::uuid, '2022-02-17T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Stephen Ye', null, null, 'stephen@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'Australia', null, null, null, null, 0, null, null),
  ('981bc28c-58bd-4a4e-862f-d4993918b8dd'::uuid, '2020-01-01T00:00:00Z'::timestamptz, '2020-01-01T00:00:00Z'::timestamptz, 'Malinda Dharmakeerthi', null, null, 'malinda@rincovitch.com.au', 'jason@rincovitch.com.au', null, 'User', 'Australia', null, null, null, null, 0, null, null),
  ('036516f2-bb10-4e12-8feb-1b870cea0b60'::uuid, '2026-05-21T10:36:42.862736Z'::timestamptz, '2026-05-21T10:36:42.862737Z'::timestamptz, 'Nam Le', 'PT&REO', null, 'nam.le@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, null, null, 0, null, null),
  ('16867f45-1afd-4245-b657-17fa3f51c73a'::uuid, '2026-08-14T02:15:35.855045Z'::timestamptz, '2026-08-14T02:15:35.855045Z'::timestamptz, 'Linh Huynh', 'ETABS', null, 'linh.huynh@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, null, null, 0, null, null),
  ('1ad615ac-15b6-48ff-b0d9-6addd11fd476'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-07-29T03:03:07.912642Z'::timestamptz, 'Bao Pham', 'ENGINEER', null, 'bao.pham@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Engineer', null, 0, null, null),
  ('1c801c6a-3acb-456e-a579-ce08509fc3df'::uuid, '2025-08-25T00:00:00Z'::timestamptz, '2026-04-02T03:02:53.833483Z'::timestamptz, 'Khanh Nguyen', 'MODELLING', null, 'khanh.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Team Leader', null, 0, null, null),
  ('1f339a80-d67f-4197-8447-b79cc635e153'::uuid, '2025-06-02T00:00:00Z'::timestamptz, '2026-02-26T09:18:36.324922Z'::timestamptz, 'Son Lam', 'ETABS', null, 'son.lam@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Senior Engineer', null, 0, null, null),
  ('2697f0d7-724c-461a-8d27-7c7b6e3ead15'::uuid, '2026-02-02T10:06:44Z'::timestamptz, '2026-02-05T09:27:30.116737Z'::timestamptz, 'Vu Do', 'MANAGER', null, 'vu.donguyen@rincovitch.com.au', 'vu@rincovitch.com.au', '96FCEF00-994D-4BA9-ADAE-EA948702F606@admin.com.au', 'Admin', 'VietNam', null, null, null, null, 0, null, null),
  ('28a54fd8-052b-4c2d-ac46-4c7a6b3ea104'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-02-05T09:27:35.958818Z'::timestamptz, 'Vu Do Nguyen', 'MANAGER', null, 'vu@rincovitch.com.au', 'jason@rincovitch.com.au', '96FCEF00-994D-4BA9-ADAE-EA948702F606@admin.com.au', 'Admin', 'VietNam', null, null, 'Engineer Team Leader', null, 0, null, null),
  ('3ccdf3ed-d6d3-4755-a355-1eaf6689848b'::uuid, '2025-10-20T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Quan Nguyen', 'MODELLING', null, 'quan.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Drafter', null, 0, null, null),
  ('4c5019c9-6b30-4a70-9fc6-fb7cff61c59f'::uuid, '2026-07-29T03:04:21.072995Z'::timestamptz, '2026-07-29T03:04:21.072995Z'::timestamptz, 'TrungTheNguyen', 'ENGINEER', null, 'trung.thenguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, null, null, 0, null, null),
  ('5420be9c-6429-42ad-8ab1-ceabb698fe34'::uuid, '2025-03-19T00:00:00Z'::timestamptz, '2026-02-26T08:19:24.660767Z'::timestamptz, 'Duc Pham', 'ENGINEER', null, 'duc.pham@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Senior Engineer', null, 0, null, null),
  ('5586331f-06d9-4c13-91f1-d696700e7c0f'::uuid, '2026-05-29T04:40:12.540923Z'::timestamptz, '2026-05-29T04:40:12.540923Z'::timestamptz, 'Dung Do', 'ENGINEER', null, 'dung.do@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, null, null, 0, null, null),
  ('5ef78364-4c21-4805-8deb-b9c0e5932974'::uuid, '2026-03-16T05:00:18.460389Z'::timestamptz, '2026-03-16T05:00:18.460389Z'::timestamptz, 'Tam Phan', 'MODELLING', null, 'tam.phan@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Drafter & Arch', null, 0, null, null),
  ('8e154e99-1088-4a9a-afbd-c41a69e12975'::uuid, '2026-06-15T02:53:39Z'::timestamptz, '2026-06-15T02:53:46.966238Z'::timestamptz, 'Khang Trinh', 'MODELLING', null, 'khang.trinh@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, null, null, 0, null, null),
  ('8e428aeb-3ef8-4303-aba2-0cb6c1148ff6'::uuid, '2025-07-14T00:00:00Z'::timestamptz, '2026-08-10T09:06:30.011646Z'::timestamptz, 'Hoang Pham', 'PT&REO', null, 'Hoang.Pham@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Drafter', null, 0, null, null),
  ('8f4db68c-dbcf-4c2f-8e0c-7fa8c79a74ff'::uuid, '2025-07-24T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Trung Nguyen', 'PT&REO', null, 'trung.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Drafter', null, 0, null, null),
  ('9c9dc314-b108-418c-abe8-f11e5fea9e01'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Nhan Nguyen', 'MODELLING', null, 'nhan.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'Admin', 'VietNam', null, null, 'BIM Manager', null, 0, null, null),
  ('a4a0627a-7706-4f91-af05-38074c5693ea'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-02-09T02:42:26.121141Z'::timestamptz, 'Cuong Pham', 'PT&REO', null, 'cuong.pham@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Line Manager', null, 0, null, null),
  ('a636baba-726e-4a41-afac-beb1be955187'::uuid, '2026-06-01T01:22:09.434107Z'::timestamptz, '2026-06-01T01:22:09.434107Z'::timestamptz, 'Loc Pham', 'PT&REO', null, 'loc.pham@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, null, null, 0, null, null),
  ('c792ec7a-714a-47cf-b142-35caee4489f0'::uuid, '2025-09-03T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Nhan Pham', 'ENGINEER', null, 'nhan.pham@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Engineer', null, 0, null, null),
  ('cc23943c-4f29-43b9-bd43-1b0bedd72fd8'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-02-10T01:22:54.696969Z'::timestamptz, 'Nguyen Ly', 'MODELLING', null, 'nguyen.ly@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Team Leader', null, 0, null, null),
  ('cf876ebb-62e6-464a-8291-f4e63c1a3a2a'::uuid, '2025-09-03T00:00:00Z'::timestamptz, '2026-02-26T02:15:41.443466Z'::timestamptz, 'Tien Tran', 'PT&REO', null, 'tien.tran@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'Leader', 'VietNam', null, null, 'Senior Drafter', null, 0, null, null),
  ('d062a67b-8c6d-473d-bd18-2a7caf60ce13'::uuid, '2026-02-03T04:20:56.440773Z'::timestamptz, '2026-02-03T04:20:56.440773Z'::timestamptz, 'Admin', 'MODELLING', null, '96FCEF00-994D-4BA9-ADAE-EA948702F606@admin.com.au', 'vu@rincovitch.com.au', 'vu@rincovitch.com.au', 'AdminApp', 'VietNam', null, null, null, null, 0, null, null),
  ('dd9f64e9-dc7f-493e-b3e1-9a6de209c4c6'::uuid, '2025-04-21T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Anh Nguyen', 'PT&REO', null, 'anh.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Drafter', null, 0, null, null),
  ('dee06699-e573-4182-9094-4b6e21a0420f'::uuid, '2025-05-27T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Ngan Tran', 'ENGINEER', null, 'ngan.tran@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Engineer', null, 0, null, null),
  ('e5feabe4-bee1-4f40-9b79-5598ab2e7fc4'::uuid, '2025-08-08T00:00:00Z'::timestamptz, '2026-08-07T06:47:00.84893Z'::timestamptz, 'Khiem Nguyen', 'MODELLING', null, 'khiem.nguyen@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'nhan.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Drafter', null, 0, null, null),
  ('eedfbf25-2070-49e5-802c-d26d0dbea109'::uuid, '2015-01-12T00:00:00Z'::timestamptz, '2026-02-03T06:08:35.736646Z'::timestamptz, 'Jason Le', 'MANAGER', null, 'jason@rincovitch.com.au', 'jason@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'Admin', 'VietNam', null, null, null, null, 0, null, null),
  ('f824c823-2b98-4003-ba84-47e0310cc478'::uuid, '2025-02-28T00:00:00Z'::timestamptz, '2026-01-24T00:00:00Z'::timestamptz, 'Ky Phan', 'ENGINEER', null, 'ky.phan@rincovitch.com.au', 'vu.donguyen@rincovitch.com.au', 'khanh.nguyen@rincovitch.com.au', 'User', 'VietNam', null, null, 'Engineer', null, 0, null, null)
on conflict (id) do update set
  created_at = excluded.created_at,
  update_at = excluded.update_at,
  name = excluded.name,
  team = excluded.team,
  color = excluded.color,
  email = excluded.email,
  create_by = excluded.create_by,
  update_by = excluded.update_by,
  user_role = excluded.user_role,
  location = excluded.location,
  image = excluded.image,
  full_name = excluded.full_name,
  position = excluded.position,
  manager_id = excluded.manager_id,
  level = excluded.level,
  layout = excluded.layout,
  password = excluded.password;

insert into public."APEX_User_Role" (user_id, role_id)
select u.id, r.id
from public."APEX_User" u
join public."APEX_Role" r
  on r.code = case lower(trim(u.user_role))
    when 'user' then 'user'
    when 'leader' then 'leader'
    when 'admin' then 'admin'
    when 'adminapp' then 'admin_app'
    else 'user'
  end
where u.user_role is not null
  and trim(u.user_role) <> ''
on conflict (user_id, role_id) do nothing;
