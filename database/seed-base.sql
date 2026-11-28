-- TRUCKhna — base reference data (safe for production).
-- Contains NO users, NO payments. Plans/prices are starting values the admin edits from the dashboard.

INSERT INTO wilayas (code, name_ar, name_fr, lat, lng) VALUES
 (1,'أدرار','Adrar',27.874,-0.294),(2,'الشلف','Chlef',36.165,1.334),(3,'الأغواط','Laghouat',33.800,2.865),
 (4,'أم البواقي','Oum El Bouaghi',35.877,7.113),(5,'باتنة','Batna',35.556,6.174),(6,'بجاية','Béjaïa',36.751,5.084),
 (7,'بسكرة','Biskra',34.850,5.728),(8,'بشار','Béchar',31.617,-2.215),(9,'البليدة','Blida',36.470,2.828),
 (10,'البويرة','Bouira',36.375,3.900),(11,'تمنراست','Tamanrasset',22.785,5.523),(12,'تبسة','Tébessa',35.404,8.124),
 (13,'تلمسان','Tlemcen',34.878,-1.315),(14,'تيارت','Tiaret',35.371,1.317),(15,'تيزي وزو','Tizi Ouzou',36.712,4.045),
 (16,'الجزائر','Alger',36.754,3.059),(17,'الجلفة','Djelfa',34.673,3.263),(18,'جيجل','Jijel',36.820,5.766),
 (19,'سطيف','Sétif',36.190,5.410),(20,'سعيدة','Saïda',34.830,0.150),(21,'سكيكدة','Skikda',36.876,6.909),
 (22,'سيدي بلعباس','Sidi Bel Abbès',35.190,-0.630),(23,'عنابة','Annaba',36.900,7.766),(24,'قالمة','Guelma',36.462,7.426),
 (25,'قسنطينة','Constantine',36.365,6.615),(26,'المدية','Médéa',36.264,2.753),(27,'مستغانم','Mostaganem',35.931,0.089),
 (28,'المسيلة','M''Sila',35.705,4.541),(29,'معسكر','Mascara',35.396,0.140),(30,'ورقلة','Ouargla',31.950,5.325),
 (31,'وهران','Oran',35.697,-0.633),(32,'البيض','El Bayadh',33.683,1.017),(33,'إليزي','Illizi',26.483,8.467),
 (34,'برج بوعريريج','Bordj Bou Arréridj',36.073,4.761),(35,'بومرداس','Boumerdès',36.766,3.477),(36,'الطارف','El Tarf',36.767,8.313),
 (37,'تندوف','Tindouf',27.674,-8.147),(38,'تيسمسيلت','Tissemsilt',35.607,1.811),(39,'الوادي','El Oued',33.368,6.867),
 (40,'خنشلة','Khenchela',35.435,7.143),(41,'سوق أهراس','Souk Ahras',36.286,7.951),(42,'تيبازة','Tipaza',36.589,2.447),
 (43,'ميلة','Mila',36.450,6.264),(44,'عين الدفلى','Aïn Defla',36.264,1.968),(45,'النعامة','Naâma',33.267,-0.317),
 (46,'عين تموشنت','Aïn Témouchent',35.297,-1.140),(47,'غرداية','Ghardaïa',32.490,3.670),(48,'غليزان','Relizane',35.737,0.556),
 (49,'تيميمون','Timimoun',29.263,0.231),(50,'برج باجي مختار','Bordj Badji Mokhtar',21.330,0.950),(51,'أولاد جلال','Ouled Djellal',34.420,5.070),
 (52,'بني عباس','Béni Abbès',30.130,-2.170),(53,'عين صالح','In Salah',27.200,2.470),(54,'عين قزام','In Guezzam',19.570,5.770),
 (55,'تقرت','Touggourt',33.100,6.070),(56,'جانت','Djanet',24.550,9.480),(57,'المغير','El M''Ghair',33.950,5.920),
 (58,'المنيعة','El Meniaa',30.580,2.880)
ON CONFLICT (code) DO NOTHING;

INSERT INTO subscription_plans (code, name_ar, name_fr, description_ar, description_fr, audience, price_dzd, duration_days, features_ar, features_fr, is_featured, sort_order) VALUES
 ('monthly', 'الاشتراك الشهري', 'Abonnement mensuel', 'وصول كامل للمنصة لمدة 30 يوماً', 'Accès complet à la plateforme pendant 30 jours',
  'all', 2500, 30,
  ARRAY['نشر عروض وطلبات غير محدودة','التواصل المباشر مع الأطراف','الخريطة التفاعلية','الإشعارات الفورية'],
  ARRAY['Annonces illimitées','Contact direct','Carte interactive','Notifications'], FALSE, 1),
 ('annual', 'الاشتراك السنوي', 'Abonnement annuel', 'وصول كامل لمدة 365 يوماً بسعر مخفض', 'Accès complet pendant 365 jours à prix réduit',
  'all', 24000, 365,
  ARRAY['كل مزايا الاشتراك الشهري','توفير شهرين','أولوية في الدعم'],
  ARRAY['Tous les avantages du mensuel','Deux mois offerts','Support prioritaire'], TRUE, 2)
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_settings (key, value) VALUES
 ('auto_approve_listings', 'false'),
 ('public_preview_enabled', 'true'),
 ('expiry_reminder_days', '3'),
 ('bank_transfer', '{"enabled": false, "account_holder": "", "ccp_account": "", "rip": "", "instructions_ar": "", "instructions_fr": ""}')
ON CONFLICT (key) DO NOTHING;

INSERT INTO site_content (key, value_ar, value_fr) VALUES
 ('hero.title', 'المنصة الجزائرية الرائدة', 'La plateforme algérienne de référence'),
 ('hero.subtitle', 'نربط أصحاب البضائع بالناقلين وأصحاب الشاحنات عبر 58 ولاية، بسرعة وأمان وشفافية.', 'Nous connectons les propriétaires de marchandises aux transporteurs dans les 58 wilayas, rapidement et en toute sécurité.'),
 ('services.body', 'نقل البضائع بين الولايات، النقل المبرد، نقل مواد البناء، نقل الأثاث، والنقل الصناعي الثقيل.', 'Transport inter-wilayas, frigorifique, matériaux de construction, déménagement et transport industriel.'),
 ('help.body', 'للمساعدة راسلنا عبر نموذج الإبلاغ داخل حسابك أو عبر البريد الإلكتروني المذكور أسفل الصفحة.', 'Pour toute aide, utilisez le formulaire de signalement dans votre compte ou écrivez-nous à l''adresse en bas de page.'),
 ('footer.contact_email', '', ''),
 ('footer.contact_phone', '', '')
ON CONFLICT (key) DO NOTHING;
