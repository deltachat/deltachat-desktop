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
  with the messages 'Outgoing to the group', 'Incoming from Carol'
  and 'Second outgoing to the group'
- the mailing list 'Legacy Mailing List'
  with the message 'Incoming from the mailing list' from 'Dave Legacy' (`dave@example.org`)

It also contains encrypted chats with the key-contact 'Bob Encrypted',
who has the same address `bob@example.org` as the address-contact 'Bob Legacy':

- a 1:1 chat with 'Bob Encrypted',
  with the messages 'Outgoing to encrypted Bob' and 'Incoming from encrypted Bob'
- the group 'Encrypted Group' with 'Bob Encrypted',
  with the messages 'Outgoing to the encrypted group',
  'Incoming from Bob in the encrypted group'
  and 'Second outgoing to the encrypted group'

Both 1:1 chats additionally contain an outgoing message that failed to send
with the error 'Number of retries exceeded the limit.':
'Failed to Bob' in the chat with 'Bob Legacy'
and 'Failed to encrypted Bob' in the chat with 'Bob Encrypted'.

The key of 'Bob Encrypted' was taken from the vCard of a second, unconnected profile.

The mailing list and all incoming messages were inserted into the database directly,
as they are only created by incoming mails.
The failed messages were inserted directly as copies of the first outgoing message
of their chat, as a failure can't be provoked without a working relay.
Their `mime_in_reply_to` and `mime_references` were set like for received mails,
otherwise core fails to send a reply to their chat.
Importing the backup with a newer core migrates the unencrypted chats to read-only ones,
while the encrypted chats must stay writable.
