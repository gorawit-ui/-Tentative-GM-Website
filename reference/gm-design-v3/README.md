# GM One Stop Service — design v3 (Cloud Dancer)

ต้นฉบับจาก design handoff v3 ที่ผู้ใช้รับแล้ว (`D-TP-36`) ใช้ตั้งแต่ U01 (`D-TP-46`) แทน `reference/gm-design-tokens/` ซึ่งเก็บไว้เป็นประวัติ

- `tokens.json`, `tokens.css` — ค่าจริง; `apps/web/src/styles/` เก็บสำเนาตรงตัว (test `source-rules.test.ts`) **ห้ามแก้ที่ใดที่เดียว**
- `contrast-table.csv` — คู่สี 1,288 คู่กับเกณฑ์; `apps/web/src/styles/tokens.test.ts` คำนวณซ้ำจากค่าที่แอปใช้จริง
- `design-rules.md`, `component-spec.md`, `Screen-Annotations.md`, `State-Matrix.md`, `Revision-v3.md` — กติกาของแต่ละหน้า เมื่อขัดกับ `docs/spec` เรื่องสิทธิ์หรือข้อมูล ให้ `docs/spec` ชนะ

`tokens.css` มีแต่ค่า; CSS ของ component อยู่ `apps/web/src/styles/components.css`
