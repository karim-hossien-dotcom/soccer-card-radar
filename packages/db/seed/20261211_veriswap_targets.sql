-- V5 seed: VeriSwap targets, 90-day comps (Sep 12 - Dec 11 2026) and listing links.
-- NOT APPLIED. Applied by hand only after Karim's yes, after migration 20261211_veriswap_target.sql. Idempotent.
-- Comps are PROVISIONAL (checked = false): Card Ladder sales read Nov 12 2026 (in-window rows only) plus SportsCardsPro
-- records (eBay, Goldin, Fanatics) read Dec 11 2026. 130point and PSA Auction Prices were not reachable. Same sale on
-- both sources counted once. No 90-day sale -> compPrice null (the trade check refuses that target until one exists).
insert into "VeriswapTarget" ("key","player","cardNumber","variation","parallel","printRun","grade","compPrice","compSampleSize","compAsOf","compSource","compSales","confidence","notes") values
('cr7-93-refractor-psa9','Cristiano Ronaldo','93','With Ball','Refractor',null,'PSA 9',490.4,2,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-03", "price": 610.8, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-20", "price": 370.0, "source": "cardladder_sales (Nov 12 research); sportscardspro (eBay/Goldin/Fanatics records)"}]'::jsonb,'low','Nov 3 title lacks ''With Ball'' but is on the With Ball PSA spec (verifier Nov 12).'),
('cr7-93-refractor-psa10','Cristiano Ronaldo','93','With Ball','Refractor',null,'PSA 10',1840.0,6,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-03", "price": 2500, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-11-02", "price": 2100, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-11-01", "price": 2520, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-20", "price": 1550, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-03", "price": 1580, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-22", "price": 1375.69, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'medium','Two price levels: Sep-Oct about $1,375-1,580, Nov $2,100-2,520. The Nov 1 Fanatics row counted once. SportsCardsPro shows the $1,375.69 sale on Oct 18.'),
('cr7-93-blue-psa10','Cristiano Ronaldo','93','With Ball','Blue Refractor',150,'PSA 10',6000,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-09-13", "price": 6000, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low','SportsCardsPro shows no sale since Jul 2024: sources disagree.'),
('cr7-93-gold-psa9','Cristiano Ronaldo','93','With Ball','Gold Refractor',50,'PSA 9',null,0,null,null,'[]'::jsonb,null,'No 90-day sale. Newest: May 10 2026 $20,740 (Goldin).'),
('cr7-93-orange-psa9','Cristiano Ronaldo','93','With Ball','Orange Refractor',25,'PSA 9',null,0,null,null,'[]'::jsonb,null,'No 90-day sale. Newest: Aug 27 2026 $9,007.20 (Card Ladder). Asks of $1,150-1,350 are far under it: check cert and photo first.'),
('cr7-93-orange-psa10','Cristiano Ronaldo','93','With Ball','Orange Refractor',25,'PSA 10',null,0,null,null,'[]'::jsonb,null,'No 90-day sale. Newest: May 22 2026 $30,000 (Fanatics).'),
('cr7-93-purple-psa10','Cristiano Ronaldo','93','With Ball','Purple Refractor',250,'PSA 10',4440.0,2,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-10-18", "price": 4920, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-13", "price": 3960, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low','SportsCardsPro newest is Jun 30 2026 $3,500: its coverage is thin here.'),
('mbappe-41-refractor-psa9','Kylian Mbappe','41',null,'Refractor',null,'PSA 9',850,5,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-05", "price": 850, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-25", "price": 860, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-19", "price": 850, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-14", "price": 823, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-13", "price": 870, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'medium',null),
('mbappe-41-refractor-psa10','Kylian Mbappe','41',null,'Refractor',null,'PSA 10',2600,5,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-12-07", "price": 2600, "source": "sportscardspro (eBay/Goldin/Fanatics records)"}, {"date": "2026-11-17", "price": 2675, "source": "sportscardspro (eBay/Goldin/Fanatics records)"}, {"date": "2026-11-02", "price": 2139, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-18", "price": 2550, "source": "cardladder_sales (Nov 12 research); sportscardspro (eBay/Goldin/Fanatics records)"}, {"date": "2026-09-20", "price": 2760, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'medium','The Oct 18 / Oct 19 $2,550 rows are one sale.'),
('mbappe-41-purple-psa9','Kylian Mbappe','41',null,'Purple Refractor',250,'PSA 9',2325,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-04", "price": 2325, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low',null),
('mbappe-41-purple-psa10','Kylian Mbappe','41',null,'Purple Refractor',250,'PSA 10',4280.97,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-09-26", "price": 4280.97, "source": "cardladder_sales (Nov 12 research); sportscardspro (eBay/Goldin/Fanatics records)"}]'::jsonb,'low','Same copy sold Jun 14 2026 (Goldin #176/250).'),
('mbappe-41-blue-psa9','Kylian Mbappe','41',null,'Blue Refractor',150,'PSA 9',4250,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-05", "price": 4250, "source": "cardladder_sales (Nov 12 research); sportscardspro (eBay/Goldin/Fanatics records)"}]'::jsonb,'low',null),
('mbappe-41-blue-psa10','Kylian Mbappe','41',null,'Blue Refractor',150,'PSA 10',null,0,null,null,'[]'::jsonb,null,'No 90-day sale. Newest: Jul 12 2026 $11,400 / $11,100 (Card Ladder).'),
('messi-1-refractor-psa10','Lionel Messi','1','Right Leg Forward','Refractor',null,'PSA 10',1688.0,10,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-01", "price": 2880, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-11-01", "price": 3000, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-15", "price": 2200, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-06", "price": 1999.99, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-28", "price": 1776, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-28", "price": 1600, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-26", "price": 1400, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-26", "price": 1600, "source": "cardladder_sales (Nov 12 research); sportscardspro (eBay/Goldin/Fanatics records)"}, {"date": "2026-09-15", "price": 1300, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-09-15", "price": 1400, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'medium','Rising. Three identical Nov 1 $2,880 rows counted once.'),
('messi-1-purple-psa10','Lionel Messi','1','Right Leg Forward','Purple Refractor',250,'PSA 10',6075.0,2,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-10-27", "price": 6150, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-13", "price": 6000, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low',null),
('messi-1-blue-psa9','Lionel Messi','1','Right Leg Forward','Blue Refractor',150,'PSA 9',6000,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-11-01", "price": 6000, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low','MBA sticker on the slab. Prior sale Jul 12 2026 $3,360.'),
('messi-1-blue-psa10','Lionel Messi','1','Right Leg Forward','Blue Refractor',150,'PSA 10',12150.0,2,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-10-27", "price": 10300, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-23", "price": 14000, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low',null),
('messi-1-green-psa10','Lionel Messi','1','Right Leg Forward','Green Refractor',99,'PSA 10',11388,1,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-09-17", "price": 11388, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low',null),
('salah-24-purple-psa10','Mohamed Salah','24',null,'Purple Refractor',250,'PSA 10',610.88,2,'2026-12-11','cardladder_sales+sportscardspro','[{"date": "2026-10-10", "price": 560, "source": "cardladder_sales (Nov 12 research)"}, {"date": "2026-10-10", "price": 661.75, "source": "cardladder_sales (Nov 12 research)"}]'::jsonb,'low','Jun-Aug 2026 sales were $400-410.')
on conflict ("key") do update set "compPrice" = excluded."compPrice", "compSampleSize" = excluded."compSampleSize",
  "compAsOf" = excluded."compAsOf", "compSource" = excluded."compSource", "compSales" = excluded."compSales",
  "confidence" = excluded."confidence", "notes" = excluded."notes", "checked" = false, "updatedAt" = now();

-- Link the 28 non-base listings that were never valued. Not linked: a5d3d64e-6d69-4985-9469-b4dd355e0981
-- ('R/L FRWRD-BLUE REFRACTOR ... /1 PSA 9', $7,000): '/1' does not fit the Blue /150 parallel; check the listing first.
update "VeriswapListing" l set "veriswapTargetId" = t."id" from (values
('a5ccd1c7-a429-4402-90ca-4d1e03d93b6b','cr7-93-refractor-psa9'),
('e1b30dbb-5838-4142-8326-97f962d6f5b7','cr7-93-refractor-psa10'),
('d6c26c62-1079-45f5-94d5-3d902bc65f28','cr7-93-refractor-psa10'),
('a5db5ba2-b9e6-473c-afd9-1dff024c3eff','cr7-93-blue-psa10'),
('768d5cce-1c29-4cda-b89e-c7a20204ec55','cr7-93-gold-psa9'),
('d6cfc9cc-31ad-47d5-85e2-4651e555345d','cr7-93-orange-psa9'),
('ff10bf0d-73cb-4497-9aaf-49caa841bac2','cr7-93-orange-psa9'),
('e28e5693-2cb9-451c-8748-ab2b813461a1','cr7-93-orange-psa9'),
('2bbd56dd-bf50-4084-a8d6-9ac2a0490b0e','cr7-93-orange-psa10'),
('bb7d8554-cdd6-4fad-82ae-3c7d60e558a4','cr7-93-purple-psa10'),
('eddb4986-68da-4fcb-add3-5019ca56a29b','mbappe-41-refractor-psa9'),
('81e5f7a1-3949-4565-ab98-631c27754dc9','mbappe-41-refractor-psa9'),
('2cf5467a-1581-4a48-9974-b2cbd1f9d5e2','mbappe-41-refractor-psa10'),
('d70aa9f4-52c2-4490-b936-1e718c925df1','mbappe-41-refractor-psa10'),
('c87b7c7a-098a-4411-9c49-a0a9f185a1de','mbappe-41-purple-psa9'),
('13f53070-f20c-4fbb-bc1b-4e185a4393f3','mbappe-41-purple-psa10'),
('1f7da3c8-4321-449f-9af7-51f6346788a7','mbappe-41-blue-psa9'),
('b9360696-8d3f-41c4-bf99-b1c932e3002b','mbappe-41-blue-psa10'),
('e4e345f8-251b-4454-b68c-6bbf5e73678c','messi-1-refractor-psa10'),
('57dd4ea4-d2ae-425b-b1df-5d2db1e74efa','messi-1-refractor-psa10'),
('e2ac8bdb-ba15-48f1-90a2-386d70d14bef','messi-1-refractor-psa10'),
('c2af0184-766c-41ad-9b2f-d5553377d260','messi-1-purple-psa10'),
('a8d191f8-2e13-4065-9221-6919d2c831e3','messi-1-purple-psa10'),
('8c40f538-57a8-480a-a300-5d41d6c59d99','messi-1-blue-psa9'),
('222f45d2-2537-44d9-b2a9-e219cd613e77','messi-1-blue-psa10'),
('5c6a32ce-77f8-4e51-89e9-6c4bb7a31ac1','messi-1-green-psa10'),
('83301eef-246b-4290-9410-ac4ff8fe92ec','messi-1-green-psa10'),
('100f9ced-1e00-4160-b7dc-98ec9930bb1d','salah-24-purple-psa10')
) v("externalId","key") join "VeriswapTarget" t on t."key" = v."key" where l."externalId" = v."externalId";
