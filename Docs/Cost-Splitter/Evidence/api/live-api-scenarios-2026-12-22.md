# Live API Evidence: Cost Splitter, 22 December 2026

- **Site:** https://abhijatri.vercel.app (production frontend; `/api/v1` is proxied to the production backend).
- **Browser:** the Claude desktop app's built-in browser (Chromium). Viewports: desktop 1211 x 908 and mobile 375 x 812.
- **Account:** the project lead's own verified Member account, signed in by the lead. No credentials were seen or stored.
- **Test data:** one test ledger, "QA test ledger (Cost Splitter audit, safe to close)", id `379e9dff-dc09-4dc4-ad2d-42009fe7e1ed`. Its other participants are three placeholder names (Rafi, Tania, Rafi). No other ledger was read or changed. The lead's real tour ledger was not opened.
- **Method:** the requests were sent from the signed-in page with `fetch`. Each one carried the session cookie, the CSRF token and a new `Idempotency-Key`, the same way the app sends them. Expected values were worked out by hand before each run and then checked with a Python script. The script appears at the end of this file.

Participant ids: S = Shahriar (owner, 6a4fc63f…), R1 = Rafi (30277fc9…), T = Tania (6037caae…), R2 = second Rafi (c151ea92…). Amounts are in paisa.

## Splitting (CS-ALG)

| Test | Request | Expected | Actual | Result |
| --- | --- | --- | --- | --- |
| CS-ALG-01 | ৳1,000 EQUAL S, R1, T (made in the UI) | 33334 / 33333 / 33333, sum 100000 | 33334 / 33333 / 33333; "Shahriar got one extra paisa" | Pass |
| CS-ALG-02 | ৳1,001 EQUAL by 4 | 25025 each | 25025 each | Pass |
| CS-ALG-03 | ৳900 paid by R1, EQUAL S, R1, T | each 30000; R1 +60000 | each 30000 | Pass |
| CS-ALG-04 | ৳1,000 paid S 600 + T 400, EQUAL by 4 | shares 25000; payers 60000 / 40000 | as expected | Pass |
| CS-ALG-05 | ৳1,000 EXACT 100 / 200 / 700 | 10000 / 20000 / 70000 | as expected | Pass |
| CS-ALG-06 | ৳999.99 PERCENT 50 / 30 / 20 | 49999 / 30000 / 20000 (largest remainder: T and R1 get the 2 extra paisa) | 49999 / 30000 / 20000, extra to T and R1 | Pass |
| CS-ALG-07 | ৳1,001 SHARES 2:1:1 | 50050 / 25025 / 25025 | as expected | Pass |
| CS-ALG-08 | ৳123.45 EQUAL by 3 | 4115 each | 4115 each | Pass |
| CS-ALG-09 | "১২৩.৪৫" (Bangla digits) EQUAL by 4 | 12345; 3087 / 3086 / 3086 / 3086 | as expected | Pass |
| CS-ALG-10 | PERCENT 33.33 x 3 | 422 MUST_ADD_UP (sums to 99.99 %) | 422 `split.entries` MUST_ADD_UP | Pass |

## Amount validation (CS-VAL)

| Input | Expected | Actual |
| --- | --- | --- |
| `12,34` | 422 INVALID_VALUE (issue #119 regression) | 422 INVALID_VALUE; the UI shows "This number cannot be read." |
| `abc` | 422 INVALID_VALUE | 422 INVALID_VALUE |
| `0` | 422 OUT_OF_RANGE | 422 OUT_OF_RANGE |
| `-5` | 422 OUT_OF_RANGE | 422 OUT_OF_RANGE |
| `1e3` | 422 INVALID_VALUE | 422 INVALID_VALUE |
| `10.001` | 422 TOO_PRECISE | 422 TOO_PRECISE |
| `1000000.01` | 422 OUT_OF_RANGE (max ৳10,00,000) | 422 OUT_OF_RANGE |

## Balances (CS-BAL)

After the expenses above, the ledger returned S +354279, R1 −105584, T −195584, R2 −53111. The sum is 0. An independent recomputation from every payer and share row gave the same four numbers. Total spent: 714889.
The ledger suggested 3 transfers: T→S 195584, R1→S 105584, R2→S 53111. With three debtors and one creditor, 3 is the minimum.

## Settlements (CS-SET)

| Test | Request | Expected | Actual |
| --- | --- | --- | --- |
| CS-SET-02 | S records RECEIVED ৳500 from R1 (bKash) | CONFIRMED at once; R1 −105584 → −55584 | CONFIRMED; −55584 |
| CS-SET-03 | S records RECEIVED ৳1,955.84 from T (cash) | CONFIRMED; T → 0 | CONFIRMED; 0 |
| CS-SET-04 | S records RECEIVED ৳600 from R2, who owes ৳531.11 | 409 OVERPAY_NOT_ACKNOWLEDGED with owed 53111 | 409 OVERPAY_NOT_ACKNOWLEDGED, `owed_paisa` 53111 |
| CS-SET-05 | S records PAID ৳10 to R2, though S owes R2 nothing | 409 overpay | 409, `owed_paisa` 0 |
| CS-SET-06 | The same body sent twice with the same Idempotency-Key, then again with a new key and the same client_id | replay 201, 201; then 200 `duplicate_recovered`, same settlement id | 201, 201, 200; same id; `duplicate_recovered: true` |

## Edit, delete and stale versions (CS-EXP)

| Test | Request | Expected | Actual |
| --- | --- | --- | --- |
| CS-EXP-04 | Author edits T5 to ৳1,200 EXACT 100 / 400 / 700 | version 2; S +20000, R1 −20000 | 200, version 2; S 98695 → 118695, R1 −55584 → −75584 |
| CS-EXP-05 | Edit again with the old `expected_version` | 409 STALE_VERSION | 409 STALE_VERSION |
| CS-EXP-06 | Change only the amount of an EXACT expense | 422 MUST_ADD_UP (old exact rows no longer add up) | 422 `split.entries` MUST_ADD_UP |
| CS-EXP-07 | Delete T3 (R1 paid ৳900) | soft delete; S +30000, R1 −60000 net, T +30000 | 200; S 148695, R1 −135584, T 30000, R2 −43111 (sum 0) |

## Defect evidence

- **CS-DEF-01 (plan lost on create):** `PUT /api/v1/ledgers/379e9dff…/plan` returned 422 with `{"field":"max","code":"BELOW_MINIMUM"}` (request id 23546096-c292-4271-a70c-02b98aaf65b5). The page still opened the People screen and showed no error. Screenshots: `CS-BUD-01a-…`, `CS-BUD-01b-…`.
- **CS-DEF-02 (duplicate names):** the ledger was created with the placeholders "Rafi", "Tania", "Rafi" and no warning appeared. "Who owes whom" then listed `Rafi → Shahriar ৳1,355.84` and `Rafi → Shahriar ৳131.11`. The CSV header read `Shahriar,Rafi,Tania,Rafi`. Settlement history read `Rafi → Shahriar ৳100.00` without saying which Rafi.
- **CS-DEF-03 (receipt key):** `POST /expenses` with `receipt_object: "../not-a-real-object/anything.jpg"` returned 201 with `has_receipt: true` (expense 6bc09fa2-b575-4428-aaae-ccfb87bc148c, request id fc274965-0dcd-4d75-83f3-2df8471ec333).

## Recomputation script

```python
ex = [("S",12345,{"S":3087,"R1":3086,"T":3086,"R2":3086}), ("S",12345,{"S":4115,"R1":4115,"T":4115}),
      ("S",100100,{"S":50050,"R1":25025,"T":25025}), ("S",99999,{"S":49999,"R1":30000,"T":20000}),
      ("S",100000,{"S":10000,"R1":20000,"T":70000}),
      ({"S":60000,"T":40000},100000,{"S":25000,"R1":25000,"T":25000,"R2":25000}),
      ("R1",90000,{"S":30000,"R1":30000,"T":30000}), ("S",100100,{"S":25025,"R1":25025,"T":25025,"R2":25025}),
      ("S",100000,{"S":33334,"R1":33333,"T":33333})]
b = dict.fromkeys(["S","R1","T","R2"], 0)
for payer, amount, shares in ex:
    assert sum(shares.values()) == amount
    for k, v in (payer if isinstance(payer, dict) else {payer: amount}).items(): b[k] += v
    for k, v in shares.items(): b[k] -= v
print(b, sum(b.values()))  # {'S': 354279, 'R1': -105584, 'T': -195584, 'R2': -53111} 0
```
