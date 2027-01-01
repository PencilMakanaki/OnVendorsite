# 6.6: NVDA checklist for the vendor portal

Prepared 1 January 2027. Not run yet.

There are five rounds. Do them in order, because each one uses what the one before it saved. You can stop
after any round. The storefront versions of the login, verify email, password and security pages passed with
NVDA in December, so this list only checks what is different or new.

## How to report

For each step, write its number and "pass", or what went wrong. For example: "2.4 pass" or "2.5 NVDA said
nothing after I pressed Save".

Steps marked RECORD need the words NVDA spoke. To copy them, open the NVDA menu (NVDA+N), then Tools, then
Speech viewer. Never copy a password or a verification code.

NVDA may use slightly different words or a different order from this list. That is fine if the meaning is
clear. Report it if something is missing, is read twice, is confusing, or leaves you not knowing where you are.

## Before you start

- Start MongoDB, the API (`npm run dev --workspace server`) and the vendor portal
  (`npm run dev:vendor --workspace client`). Use Chrome, at http://localhost:5174.
- Use the `vendor-test` account, made-up details and harmless files.
- Have ready: six different small files. Two must be PDF files and four must be PNG or JPEG pictures.
- Put the mouse away. Use only the keyboard.

Keys: NVDA+T reads the page title. H goes to the next heading, and 1 to the next level 1 heading. D goes to
the next landmark, K to the next link, B to the next button. Tab goes to the next control. NVDA+Space switches
between reading the page and typing in it. The NVDA key is usually Insert.

## Round 1: the way in

1.1 Log out if you are logged in. Open http://localhost:5174 and press NVDA+T.
    Expect: "Vendor home", then "OnVendorsite".

1.2 Refresh the page, then press Tab once. Then press Enter.
    Expect: "Skip to main content", link. After Enter, reading on starts at the main part of the page.

1.3 Press D several times.
    Expect: banner, a navigation named "Main", main, content information, and a navigation named "Legal".

1.4 Open "Create account" in the main navigation. Do not fill it in.
    Expect: "Create your vendor account", heading level 1, without pressing anything else.

1.5 Open "Log in" and log in.
    Expect: "OnVendorsite for vendors", heading level 1.

1.6 RECORD. Wait a few seconds after logging in, without pressing anything.
    Expect: the status of your application is spoken by itself, for example "You withdrew this application."

## Round 2: starting, and personal details

2.1 On the home page, find "Start a new application" and press Enter.
    Expect: "Your application", heading level 1.

2.2 RECORD. Go to the "Sections" heading and read down.
    Expect: a list with 5 items. Each is a link, followed by "Not started" or "0 of 5 required documents
    uploaded". It should be clear which words belong to which section.

2.3 Open "Personal details", then Tab through every field without typing.
    Expect: each field says its name, what kind of field it is, and that it is required. "State" and "Type of
    ID" are combo boxes.

2.4 RECORD. Tab to "Day", "Month" and "Year".
    Expect: on entering the first one, the group name "Expiry date of your ID" and the hint about leaving it
    empty. Each box says its own name.

2.5 In "Type of ID", choose "Driver's licence", then go to "Day". Then choose "Voter's card" and go to "Day".
    Expect: "required" with the driver's licence, and no "required" with the voter's card.

2.6 RECORD. Type 5 in "Day" only and press "Save and continue".
    Expect: "There is a problem", and a link "Enter the day, the month and the year".

2.7 Press Enter on that link.
    Expect: you are in "Day", and NVDA reads the error, or says the entry is invalid.

2.8 Empty "Day". Fill in the address, the state and the ID number 12345678. Keep "Voter's card". Press "Save
    and continue".
    Expect: "Business details", heading level 1.

2.9 RECORD. Read down from that heading.
    Expect: "Success: Personal details saved." Say whether NVDA also spoke it by itself.

2.10 Go back to "Personal details" and Tab to "ID number".
    Expect: an empty field, "Provided, ending 5678", and how to keep or change it.

## Round 3: business, bank and guarantors

3.1 Open "Business details" and Tab to the TIN field.
    Expect: "optional" in its name, and no "required".

3.2 RECORD. Tab to "Use my current location" and press it.
    Expect: with the button, the warning that it takes where this device is now. Then "Finding your location",
    and after that either "Location filled in" with the accuracy, or a clear error.

3.3 Empty "Longitude", keep "Latitude", and press "Save and continue".
    Expect: an error asking for the longitude too. Its link takes you to "Longitude".

3.4 Fill in everything except the TIN and save.
    Expect: "Bank details", heading level 1.

3.5 Type 123456789 as the account number and save.
    Expect: "A bank account number is exactly 10 digits". Its link takes you to the field.

3.6 Fill in the bank details correctly and save.
    Expect: "Guarantors", heading level 1.

3.7 RECORD. Tab from the first field to the last one.
    Expect: "First guarantor" when you enter the first group and "Second guarantor" when you enter the second,
    so you always know whose phone number you are typing.

3.8 Fill in both people, but type 123 as the second phone number, and save.
    Expect: an error that starts with "Second guarantor".

3.9 Correct it, using a different phone number for each person, and save.
    Expect: "Documents", heading level 1.

## Round 4: documents

4.1 Press H several times.
    Expect: one level 2 heading for each of the five kinds of document.

4.2 RECORD. Under "CV", Tab to the file button.
    Expect: "Choose a file: CV", that no file is chosen, and "PDF, up to 8.0 MB. 1 file."

4.3 Tab to "Upload CV" and press it without choosing a file.
    Expect: you move back to the file button and hear "Choose a file first".

4.4 Choose a picture instead of a PDF and press "Upload CV". In the file window you may need "All files".
    Expect: you hear "CV must be a PDF file".

4.5 RECORD. Choose a PDF and press "Upload CV".
    Expect: "File uploaded." is spoken by itself. The button is now called "Replace CV". "Uploading" may be
    too quick to hear.

4.6 RECORD. Read the line about the stored file.
    Expect: "File 1", PDF, its size, and the date and time.

4.7 Under "Government ID", upload two different files.
    Expect: after the second one you are on the heading "Government ID", and reading down tells you this is the
    most files allowed.

4.8 Press "Remove…" for file 1, then find and press "Keep".
    Expect: "Remove this file?" with the file's name. After "Keep" you are back on "Remove…".

4.9 RECORD. Press "Remove…" again, then "Remove".
    Expect: you are on the heading "Government ID" and hear "File removed."

4.10 Upload one picture as the passport photograph, one file as the CAC certificate, and nothing as the business
    photograph yet.

## Round 5: sending, history and withdrawing

5.1 Go back to your application and open "Check and send".
    Expect: "Check and send", heading level 1. Reading down: "Some things need attention", and the business
    photograph is the only thing listed. If anything else is listed, put that right too.

5.2 Press Enter on the business photograph link.
    Expect: you are on its file button, not at the top of the page.

5.3 Upload a picture that you have not used yet. Go back and open "Check and send" again.
    Expect: a heading "Everything is ready", what the review can include, and the button "Send application".

5.4 RECORD. A lost connection: stop the API with Ctrl+C in its terminal, then press "Send application".
    Expect: after a short wait, "We could not load your details. Please try again." Nothing says it was sent.

5.5 Start the API again. When it is running, press "Try again".
    Expect: you are on the heading "Check and send", and "Send application" is there again.

5.6 RECORD. Press "Send application".
    Expect: "Your application", heading level 1. Reading down: "Application sent." and that it is waiting to be
    given to an agent. Say what NVDA spoke by itself.

5.7 RECORD. Go to the "History" heading and read down.
    Expect: "Sent", then the date and time.

5.8 Open "Withdraw this application" and read the page.
    Expect: that you cannot undo it, and that a new application starts empty. The two buttons are easy to tell
    apart: "Withdraw application" and "Keep my application".

5.9 Press "Withdraw application".
    Expect: "Your application", heading level 1. Reading down: "Application withdrawn."

5.10 Open "Account" in the main navigation, then log out.
    Expect: "Your account", heading level 1. After logging out, the vendor home page for visitors.

## Last questions

- Was there any moment when NVDA was silent and you did not know what had happened?
- Was anything read twice, or too long?
- Could a blind vendor finish this alone? If not, where would they stop?

## Not covered here

Other screen readers (JAWS, VoiceOver, TalkBack), other browsers, phones, losing the connection in the middle
of an upload, and testing by someone who uses a screen reader every day.
