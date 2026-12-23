# Security

Report a problem privately through
[GitHub's report form](https://github.com/prunery-io/bonsai-shop/security/advisories/new). Please
don't open a public issue or pull request for it.

Say which plugin it's in, what someone could do with it, and how to make it happen. Leave real
passwords, tokens and customer data out of the report.

Fixes go to `main`, and that's the only version that gets them. Update your plugins to pick one up:

```bash
claude plugin marketplace update bonsai-shop
claude plugin update <plugin>@bonsai-shop
```
