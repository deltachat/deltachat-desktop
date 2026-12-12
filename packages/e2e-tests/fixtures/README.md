`dummy-account-backup.tar` is a backup of a fresh Chatmail account
created on Core v2.49.0, with profile name 'Alice',
with email set to `alice@localhost` (which is not supposed to work)
and the device chat deleted (to save space on images).

`webxdc-test-app.xdc` is packed from the sources in `webxdc-test-app/`.
After changing them, rebuild it with:

```sh
cd webxdc-test-app && rm -f ../webxdc-test-app.xdc && zip -X -D ../webxdc-test-app.xdc *
```

`legacy-unencrypted-backup.tar` is `dummy-account-backup.tar`
with unencrypted chats added on Core v2.69.0,
the last version supporting unencrypted messaging:

- a 1:1 chat with the address-contact 'Bob Legacy' (`bob@example.org`),
  with the messages 'Outgoing to Bob' and 'Incoming from Bob'
- the ad-hoc group 'Legacy Ad-hoc Group' with 'Carol Legacy' (`carol@example.org`),
  with the messages 'Outgoing to the group' and 'Incoming from Carol'
- the mailing list 'Legacy Mailing List'
  with the message 'Incoming from the mailing list' from 'Dave Legacy' (`dave@example.org`)

The mailing list and all incoming messages were inserted into the database directly,
as they are only created by incoming mails.
Importing the backup with a newer core migrates these chats to read-only ones.
