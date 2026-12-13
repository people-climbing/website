# @pplclimb.ing email setup (porkbun + gmail)

free setup for receiving and sending as `name@pplclimb.ing` using porkbun email forwarding and gmail's "send mail as".

## 1. add the forward in porkbun

1. log into porkbun -> **domain management** -> click **details** next to `pplclimb.ing` -> **email forwarding** -> **edit**.
2. add `name@pplclimb.ing` -> forward to `personal@gmail.com`.
3. check **dns records** for your root `TXT` spf record. make sure there is only **one** `v=spf1` record and that it includes google if using gmail smtp:

```text
v=spf1 include:_spf.porkbun.com include:_spf.google.com ~all
```

## 2. create a google app password

1. go to `myaccount.google.com/security` and make sure **2-step verification** is enabled.
2. go to `myaccount.google.com/apppasswords`, create an app password (e.g. `pplclimb.ing`), and copy the 16-character password.

## 3. add the address in gmail ("send mail as")

1. open gmail on desktop -> **settings (gear)** -> **see all settings** -> **accounts and import**.
2. under **send mail as**, click **add another email address**.
3. enter your display name and `name@pplclimb.ing` (uncheck **treat as an alias** for cleaner from/reply-to separation, or leave it checked to treat it as a regular alias).
4. enter the smtp details:
   - **smtp server:** `smtp.gmail.com`
   - **port:** `587` (**tls**)
   - **username:** your full personal gmail (`personal@gmail.com`)
   - **password:** the 16-character **app password** (not your normal google password)
5. gmail sends a verification email to `name@pplclimb.ing` -> porkbun forwards it to your gmail -> click the link or paste the code.
6. back in **accounts and import**, under **when replying to a message**, select **reply from the same address the message was sent to**.

## notes

- if a third-party smtp relay (e.g. resend, brevo, smtp2go) is already configured in porkbun's dns records (look for provider dkim `CNAME`/`TXT` records), use that provider's smtp host/port in step 3 instead of `smtp.gmail.com`.
- `smtp.gmail.com` works well for personal email, though some clients show `via gmail.com` because it signs with gmail's dkim. for automated shop/shipping emails (e.g. `orders@pplclimb.ing`) or clean `pplclimb.ing` dkim signing, use an smtp/api provider like resend.
