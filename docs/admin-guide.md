# Super admin handbook

This is for the person who runs GhanaMarket from the admin panel. It covers signing in and the Settings page, where the platform-wide choices live.

## Signing in

Go to `/admin/login` on the shop's address. Each sign-in needs your password and a 6-digit code from your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and so on).

At your first sign-in, you scan a QR code with the app and are shown **recovery codes**. Keep them somewhere safe, away from your phone. Each code works once, in place of the 6-digit code.

## The admin panel

The menu on the left groups the work:

| Group | Pages |
|-------|-------|
| Overview | Dashboard, Analytics |
| Marketplace | Applications (new sellers to approve), Sellers, Products, Categories, Orders, Users |
| Money | Transactions, Payment alerts, Payouts (seller withdrawals), Coupons |
| Trust & comms | Disputes, Reviews, Announcements |
| System | Audit logs (who changed what), Settings |

Press **Ctrl K** (or click the search box at the top) to find an order, user, seller or product.

## Settings

Settings has two tabs. **Store** holds what shoppers and sellers see and get: the store name, selling rules and, while it is there, the sample data. **Your account** holds your profile, how you sign in, and where you are signed in; the strip at its top shows your account's security at a glance. A link can open a tab directly: `/admin/settings?tab=account`.

A setting you change shows **You have unsaved changes** with **Discard** and **Save**; nothing is saved until you click Save. Password, profile and two-step changes open in place when you click their button.

### Profile (Your account)

**Profile**: your name, email and phone. Click **Edit** to change them. Changing the email needs your password, because you sign in with it.

### Signing in (Your account)

- **Password**: at least 12 characters. A few unrelated words make a strong one. Changing it signs you out on every other browser.
- **Two-step verification**: shows when it was set up and how many recovery codes are left.
  - **Move to a new phone**: needs your password and a code from the old phone. If the old phone is lost, choose "I don't have the old phone" and use a recovery code. The old phone keeps working until the new one is confirmed.
  - **Create new recovery codes**: when you are running low (3 or fewer), or think someone has seen them. The old codes stop working.
  - Lost both the phone and the recovery codes? Someone with access to the API server runs `npm run admin:reset-2fa`, and you set it up again at the next sign-in.
- **Where you're signed in**: every browser signed in to your account, with its address and when it was last used. Sign out any you don't recognise, or all of them except this one.

### Store name and selling (Store)

- **Name and tagline**: the shop's name and the short phrase under it. They appear in the store header and footer, page titles, search results, emails and payment notes. The preview shows the browser tab, the store header and an email as shoppers will see them.
  - The name: 2 to 40 characters; letters, numbers, spaces and `. & ' -`.
  - The tagline: 2 to 60 characters; letters, numbers, spaces and everyday punctuation.
  - The official store is renamed along with the platform.
  - **Use the name …** and **Use the tagline …** go back to the defaults set on the server.
  - Pages opened after you save show the new name and tagline. Someone who already has the shop open sees them after reloading.
- **Default commission**: the percentage the platform keeps from each sale by a seller you approve from now on. The example shows the split on a ₵100 sale. Sellers already approved keep their own rate; change it on that seller's page.
- **Pay on delivery**: turn it off, or set the largest order total it may be used for (empty: no limit). Bigger orders must be paid online. Checkout shows buyers why it isn't available. Orders already placed are not affected.

### Sample data (Store, under Before you go live)

This section appears only while the demo catalogue the store opened with is still there. Customers can see and order these products, so remove them before real customers arrive.

1. Settle anything listed under **Settle these before you remove it**, such as orders with sample products that are not delivered or cancelled yet, or returns that are still open.
2. Click **Remove sample data…**, read what will happen, and enter your password.
3. Optionally tick **Also delete sample categories that end up empty**. Sellers need at least one category to list products, so add your own first under Categories.

Removal can't be undone. Sample products that are in customers' orders, and the stores that sold them, are hidden instead of deleted, so order history stays complete. Real sellers, customers and their products are not touched. Later deploys do not bring the sample data back.

## Payment alerts

**Payment alerts** (under Money) lists payment problems that need a person. The number beside it in the menu, and the bell, count the open ones.

| Alert | What happened | Usual fix |
|-------|---------------|-----------|
| Payment matches no order | Paystack took money that no order here matches | **Refund**, unless it belongs to another app on the same Paystack account |
| Order paid twice | A second payment for an order already paid | **Refund** the second payment |
| Wrong amount paid | The amount isn't the order total, so the order wasn't confirmed | **Refund**; the buyer can then pay from their order page |
| Late payment not refunded | Paid after the order was cancelled, and the automatic refund failed | **Refund** |
| Paid here, not at Paystack | Found by the daily check: the order is marked paid, but Paystack doesn't show the payment as successful | Check the payment in Paystack's dashboard before the seller ships or is paid out, then **Mark resolved** with what you found |

**Refund** gives the money back through Paystack to the card or wallet that paid. **Mark resolved** needs a note saying what was done. Both are kept in the audit log, and resolved alerts stay under **Resolved**.

## Payouts

Each payout shows **Name confirmed by Paystack** when the network confirmed the mobile money number is registered to the name the seller gave. When it says **Name not confirmed**, check the account with the seller before approving. Sellers can't request a payout until 24 hours after changing their payout account.

## Good habits

- Keep your recovery codes up to date, and create new ones after using one.
- Check **Where you're signed in** now and then.
- Look through **Audit logs** to see who changed what, and when.
