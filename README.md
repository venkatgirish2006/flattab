# FlatTab

FlatTab splits household receipts **item by item**. Four housemates can share the rice, two can share the coffee, and a later coffee refund changes only those two shares. The app tracks who paid, who owes whom, and which repayments have already happened.

![FlatTab’s house ledger with a receipt register and spending breakdown](docs/overview.png)

## Run locally

Use Node.js 20 or newer. The project has no runtime or test dependencies.

```sh
npm start
```

Open the local address printed in the terminal. A fictional four-person household comes with six sample receipts. To try your own, open **Household settings → New household**. Export a backup first if you want to keep the current ledger.

## A two-minute demo

The opening spread shows net household spending, your balance, recorded refunds, and recent receipts. Select a category in **Spending breakdown** to see the receipts behind that amount. The **Balances** tab lists who owes money, who gets it back, and suggested repayments.

1. Add a receipt called **Rice and coffee**. Set Aarav as the payer and enter two items: **₹120 rice** shared by everyone, and **₹80 coffee** shared by Aarav and Meera.
2. Enter a **₹20 bill discount**. The total is **₹180**. Aarav and Meera each owe ₹63 of the purchase. Kabir and Isha each owe ₹27.
3. Open that receipt and record a **₹36 refund** on the coffee. The receipt total drops to **₹144**. The coffee drinkers’ shares fall to ₹45 each, and the other two shares stay at ₹27.
4. Open **Balances** to see suggested transfers. After a housemate actually pays, record that payment to update both balances.

## How the split works

- Prices are stored as integer paise. The engine allocates the bill discount proportionally across items, then divides each discounted item among its selected members. Largest remainders receive leftover paise. A stable member or item ID breaks ties.
- Each item keeps its original allocation. Partial refunds are calculated from the cumulative amount returned using the highest-averages method. Recording multiple refunds produces the same final split as recording their sum. A full refund reverses every original share exactly.
- The payer receives credit for the net amount spent. Each member is charged their share. Recording a repayment updates the payer and recipient in opposite directions, keeping the sum of all member balances at zero.

The pure functions in [engine.mjs](dist/engine.mjs) handle the money calculations separately from browser state. [The test suite](tests/engine.test.mjs) covers leftover paise, uneven splits, discounts, repeat refunds, over-refund rejection, invalid backups, and settlements. GitHub Actions runs it on pushes and pull requests.

```sh
npm test
```

## Data and hosting

The app keeps one household in the current browser’s local storage. **Household settings** lets you rename people, switch the current member, download a JSON backup, or restore a snapshot on another device. Import replaces that device’s ledger after confirmation. Households on different devices do not automatically sync. Payments are entries in the ledger for money transferred separately.

Serve `dist/` at the root or a subpath of any static web host. All scripts, icons and the illustration ship with the app. The local Node server serves only that directory.

The grocery basket illustration was generated for the FlatTab ledger. [Artwork credit and prompt](docs/artwork.txt)
