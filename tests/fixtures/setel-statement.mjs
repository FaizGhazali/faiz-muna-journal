// A made-up Setel "Custom statement" CSV in the exact shape the Setel app exports (Dec 2026 layout):
// header block, then rows with a two-line Payment Method cell. Names, stations, references, card digits
// and amounts are invented; never put a real statement in this public repo. Used by tests/setel.test.mjs.
export const SETEL_CSV = "﻿" + [
  "Custom statement,,,,,,,,",
  ",,,,,,,,",
  "Statement period:,01 Sep 2026 - 15 Dec 2026,,,,,,,",
  "Customer name:,Amir Bin Contoh,,,,,,,",
  "Email address:,amir@example.com,,,,,,,",
  ",,,,,,,,",
  ",,,,,,,,",
  ",,,,,,,,",
  "Total Spent (RM):,333.33,,,,,,,",
  ",,,,,,,,",
  "When,Transaction detail 1,Transaction detail 2,Transaction detail 3,Transaction detail 4,Transaction account details,Recipient reference,Payment Method,Amount (RM)",
  // 1 newer fuel row, paid by Setel CardTerus on a named card
  '"15 Dec 2026, 07:16 AM",Fuel - PETRONAS Jalan Contoh,11111111-aaaa-4bbb-8ccc-000000000001,PRIMAX 95 (RM1.99/L) * 2.122 L (BUDI RON95 price),Eligible balance: 230.006 L,,,"Setel CardTerus\nVISA ****1234",-4.23',
  // 2 afternoon fill-up, PM time
  '"14 Dec 2026, 10:52 PM",Fuel - PETRONAS Bandar Contoh,11111111-aaaa-4bbb-8ccc-000000000002,PRIMAX 95 (RM1.99/L) * 26.852 L (BUDI RON95 price),Eligible balance: 232.128 L,,,"Setel CardTerus\nVISA ****1234",-53.43',
  // 3 12 noon and 12 midnight
  '"01 Dec 2026, 12:05 PM",Fuel - PETRONAS Tengah Hari,11111111-aaaa-4bbb-8ccc-000000000003,PRIMAX 95 (RM1.99/L) * 1.000 L (BUDI RON95 price),Eligible balance: 260.000 L,,,"Setel CardTerus\nVISA ****1234",-1.99',
  '"01 Dec 2026, 12:05 AM",Fuel - PETRONAS Tengah Malam,11111111-aaaa-4bbb-8ccc-000000000004,PRIMAX 95 (RM1.99/L) * 1.000 L (BUDI RON95 price),Eligible balance: 261.000 L,,,"Setel CardTerus\nVISA ****1234",-1.99',
  // 4 older layout, paid by a card Setel doesn't name
  '"27 Oct 2026, 03:19 PM",Fuel - PETRONAS Pekan Contoh,492c7f,23.557 x PETRONAS Primax 95 with Pro-Drive (Subsidized V2),,,,"Credit / Debit card\nOTHERS",-46.88',
  // 5 cash-out: wallet to own bank (money out of the wallet)
  '"20 Oct 2026, 09:54 AM",DuitNow - Amir Bin Contoh,6ad6c9c038c0000000000000,20261020SVSBMYNB010ORB00000000,,Bank Contoh * 0000000000000,Transfer,"Setel Wallet\nUpdated balance: RM0.00",-475.00',
  // 6 top-up by credit card with a 1% fee (positive amount: money into the wallet)
  '"20 Oct 2026, 08:25 AM",Top-up,,,,,,"Credit card\nVISA ****1234\nConvenience fee (1%): RM4.75\nTotal amount paid: RM479.75\nUpdated balance: RM475.00",475.00',
  // 7 fuel paid from the wallet
  '"19 Oct 2026, 07:40 AM",Fuel - PETRONAS Dompet,7a7a7a,1.507 x PETRONAS Primax 95 with Pro-Drive (Subsidized V2),,,,"Setel Wallet\nUpdated balance: RM10.00",-3.00',
  // 8 a shop purchase (not fuel)
  '"18 Oct 2026, 06:00 PM",Kedai Mesra - PETRONAS Contoh,8b8b8b,2 x Air mineral,,,,"Setel CardTerus\nVISA ****1234",-3.40',
  ",,,,,,,,",
].join("\r\n") + "\r\n";
