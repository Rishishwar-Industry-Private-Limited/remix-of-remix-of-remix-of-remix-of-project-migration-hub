// Run against an isolated PostgreSQL instance only: LETTER_GARD_TEST_DB must name letter_gard_test.
import { beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const url = process.env["LETTER_GARD_TEST_DB"];
const admin = "00000000-0000-0000-0000-000000000001";
const hr = "00000000-0000-0000-0000-000000000002";
const other = "00000000-0000-0000-0000-000000000003";
const accounts = "00000000-0000-0000-0000-000000000004";
function sql(s: string) {
  if (!url || url !== "postgresql://lovable@localhost:5548/letter_gard_test")
    throw new Error("Isolated letter_gard_test database required");
  return execFileSync("psql", [url, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", s], {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
function asUser(uid: string, s: string) {
  return sql(`SET ROLE authenticated; SET "request.jwt.claim.sub"='${uid}'; ${s}`);
}
function draft(uid: string, direction = "outgoing") {
  return asUser(
    uid,
    `select letter_gard_save(null,'{"direction":"${direction}","title":"Test offer","party":"Test recipient","issue_date":"2026-11-25","content":"Test terms","category":"Employment","letter_type":"Offer"}'::jsonb);`,
  );
}
(url ? describe : describe.skip)("Letter Gard database permissions and numbering", () => {
  beforeAll(() => {
    sql(`DROP SCHEMA IF EXISTS auth CASCADE; DROP SCHEMA IF EXISTS storage CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE SCHEMA auth;
 DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role; END IF;END $$;
 CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE public.uploaded_files(id uuid DEFAULT gen_random_uuid(),bucket text,object_path text,section text,file_name text,file_type text,size_bytes bigint,uploaded_at timestamptz,status text DEFAULT 'waiting',attempts int DEFAULT 0,last_error text,drive_file_id text,drive_link text,copied_at timestamptz,UNIQUE(bucket,object_path));
 CREATE TABLE public.critical_changes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text DEFAULT 'pending');
 CREATE TABLE public.crm_target_transfers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),amount numeric,month date,cancelled_at timestamptz);
 CREATE TABLE auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth,public TO authenticated,anon,service_role;
 CREATE TABLE public.user_roles(user_id uuid,role text);
 CREATE TABLE public.department_staff(user_id uuid,department text,active boolean);
 CREATE TABLE public.crm_memberships(user_id uuid,active boolean);
 INSERT INTO auth.users(id,email) VALUES('${admin}','admin@example.test'),('${hr}','hr@example.test'),('${other}','other@example.test'),('${accounts}','accounts@example.test');
 INSERT INTO user_roles VALUES('${admin}','admin');
 INSERT INTO department_staff VALUES('${hr}','hr',true),('${other}','marketing',true),('${accounts}','accounts',true);`);
    sql(readFileSync("database/update-2026-11-25-letter-gard.sql", "utf8"));
    sql(readFileSync("database/update-2026-11-25-letter-gard.sql", "utf8")); // idempotent replay
    sql(readFileSync("database/update-2026-11-25-drive-letter-media.sql","utf8"));
  });
  it("HR creates an unnumbered draft; only one admin approval issues both numbers", () => {
    const id = draft(hr);
    expect(
      asUser(
        hr,
        `select letter_number is null and reference_number is null from letter_gard_letters where id='${id}';`,
      ),
    ).toBe("t");
    asUser(hr, `select letter_gard_act('${id}','submit');`);
    expect(() => asUser(hr, `select letter_gard_act('${id}','approve');`)).toThrow();
    asUser(admin, `select letter_gard_act('${id}','approve');`);
    expect(
      asUser(
        admin,
        `select status||'|'||coalesce(letter_number,'')||'|'||coalesce(reference_number,'') from letter_gard_letters where id='${id}';`,
      ),
    ).toMatch(/^approved\|RILOYD\/OUT\/\d{4}\/000001\|RILOYD\/REF\/\d{4}\/000001$/);
    expect(() => asUser(admin, `select letter_gard_act('${id}','approve');`)).toThrow();
  });
  it("Accounts can register received letters without issuing their own numbers", () => {
    const id = draft(accounts, "incoming");
    expect(
      asUser(
        accounts,
        `select direction||'|'||status||'|'||(letter_number is null)::text from letter_gard_letters where id='${id}';`,
      ),
    ).toBe("incoming|draft|true");
  });
  it("other staff require explicit admin-granted access", () => {
    expect(() => draft(other)).toThrow();
    expect(asUser(other, "select count(*) from letter_gard_letters;")).toBe("0");
    expect(() => asUser(hr, `select letter_gard_grant('other@example.test',true);`)).toThrow();
    asUser(admin, `select letter_gard_grant('other@example.test',true);`);
    expect(draft(other)).toMatch(/^[a-f0-9-]{36}$/);
    asUser(admin, `select letter_gard_grant('other@example.test',false);`);
    expect(asUser(other, "select count(*) from letter_gard_letters;")).toBe("0");
  });
  it("approved letters cannot be edited and revocation retains permanent numbers", () => {
    const id = draft(admin);
    asUser(
      admin,
      `select letter_gard_act('${id}','submit'); select letter_gard_act('${id}','approve');`,
    );
    const before = asUser(
      admin,
      `select letter_number||'|'||reference_number from letter_gard_letters where id='${id}';`,
    );
    expect(() =>
      asUser(
        admin,
        `select letter_gard_save('${id}','{"direction":"outgoing","title":"Edited","party":"Test","issue_date":"2026-11-25","content":"Changed"}');`,
      ),
    ).toThrow();
    expect(() => asUser(hr, `select letter_gard_act('${id}','revoke','Invalid');`)).toThrow();
    asUser(admin, `select letter_gard_act('${id}','revoke','Withdrawn');`);
    expect(asUser(admin, `select status from letter_gard_letters where id='${id}';`)).toBe(
      "revoked",
    );
    expect(
      asUser(
        admin,
        `select letter_number||'|'||reference_number from letter_gard_letters where id='${id}';`,
      ),
    ).toBe(before);
    expect(
      asUser(
        admin,
        `select string_agg(action,',' order by created_at) from letter_gard_events where letter_id='${id}';`,
      ),
    ).toBe("created,submit,approve,revoke");
  });
  it("anonymous users cannot list private letters or call approval functions", () => {
    expect(() => sql("SET ROLE anon; select * from letter_gard_letters;")).toThrow();
    expect(() => sql("SET ROLE anon; select letter_gard_workspace();")).toThrow();
  });
  it("direct authenticated writes cannot bypass approval or alter the audit ledger", () => {
    expect(() => asUser(admin, "update letter_gard_letters set letter_number='FORGED';")).toThrow();
    expect(() => asUser(admin, "delete from letter_gard_events;")).toThrow();
  });
 it('saved offer snapshots reopen unchanged and HR-only AI candidate search is enforced',()=>{
  const payload={direction:'outgoing',title:'Sales offer',party:'Asha Rao',issue_date:'2026-11-25',content:'WFH sales BDE 25000 gross',offer_snapshot:{template_id:'sales-bde',gross:25000,form:{name:'Asha Rao',job_title:'BDE',date:'2026-11-25'}}};
  const query=`select letter_gard_save(null,'${JSON.stringify(payload)}'::jsonb);`;
  expect(()=>asUser(accounts,query)).toThrow();const id=asUser(hr,query);
  expect(JSON.parse(asUser(hr,`select offer_snapshot from letter_gard_letters where id='${id}';`))).toEqual(payload.offer_snapshot);
  expect(asUser(hr,"select count(*) from letter_gard_search_offers('Asha');")).toBe('1');
  expect(()=>asUser(accounts,"select * from letter_gard_search_offers('Asha');")).toThrow();
  expect(()=>asUser(other,"select * from letter_gard_offers();")).toThrow();
 });
 it('sequential approval numbers are unique across newly saved offers',()=>{
  const first=draft(hr),second=draft(hr);
  asUser(hr,`select letter_gard_act('${first}','submit');select letter_gard_act('${second}','submit');`);
  asUser(admin,`select letter_gard_act('${first}','approve');select letter_gard_act('${second}','approve');`);
  const one=Number(asUser(admin,`select split_part(reference_number,'/',4) from letter_gard_letters where id='${first}';`));
  const two=Number(asUser(admin,`select split_part(reference_number,'/',4) from letter_gard_letters where id='${second}';`));
  expect(two).toBe(one+1);expect(one).toBeGreaterThan(0);
 });
 it('generation, approval change/revoke and target revoke are tracked once without editable analytics',()=>{
  const id=draft(hr);expect(asUser(admin,`select count(*) from letter_gard_activity where source_id='${id}' and kind='letter_generated';`)).toBe('1');
  const c=sql("insert into critical_changes default values returning id;");
  sql(`update critical_changes set status='applied' where id='${c}';update critical_changes set status='revoked' where id='${c}';update critical_changes set status='revoked' where id='${c}';`);
  expect(sql(`select string_agg(kind,',' order by occurred_at) from letter_gard_activity where source_id='${c}';`)).toBe('approval_change,approval_revocation');
  const t=sql("insert into crm_target_transfers(amount,month) values(12000,'2026-11-01') returning id;");
  sql(`update crm_target_transfers set cancelled_at=now(),amount=0 where id='${t}';update crm_target_transfers set amount=0 where id='${t}';`);
  expect(sql(`select count(*) from letter_gard_activity where source_id='${t}' and kind='target_revocation';`)).toBe('1');
  expect(asUser(hr,`select count(*) from letter_gard_activity where source_id='${c}';`)).toBe('0');
  expect(()=>asUser(admin,"insert into letter_gard_activity(kind,source_table,source_id) values('target_revocation','crm_target_transfers',gen_random_uuid());")).toThrow();
 });
 it('private incoming attachments are linked to a letter, not publicly listed',()=>{
  const id=draft(accounts,'incoming');asUser(accounts,`select letter_gard_attach('${id}','${id}/received.pdf','received.pdf','application/pdf',2048);`);
  expect(asUser(accounts,`select count(*) from letter_gard_files_for('${id}');`)).toBe('1');
  expect(()=>asUser(accounts,`select letter_gard_attach('${id}','other/received.pdf','bad.pdf','application/pdf',2048);`)).toThrow();
  expect(()=>sql('SET ROLE anon; select * from letter_gard_files;')).toThrow();
 });
 it('letters and dashboard video/image uploads enter Drive queue but volunteer KYC does not',()=>{
  sql("insert into storage.objects(bucket_id,name,metadata) values('letter-gard-files','letter/test.pdf','{\"mimetype\":\"application/pdf\",\"size\":1000}'),('marketing-assets','media/video.mp4','{\"mimetype\":\"video/mp4\",\"size\":2000}'),('marketing-assets','media/photo.jpg','{\"mimetype\":\"image/jpeg\",\"size\":3000}'),('volunteer-kyc','private/id.jpg','{}');");
  expect(sql('select queue_new_uploaded_files();')).toBe('3');expect(sql('select queue_new_uploaded_files();')).toBe('0');
  expect(sql("select count(*) from uploaded_files where bucket='volunteer-kyc';")).toBe('0');
  expect(sql("select section from uploaded_files where object_path='media/video.mp4';")).toBe('Dashboard images and videos');
 });
});
