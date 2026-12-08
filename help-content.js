/*
 * Help: every explanation in one place. The one source of the words.
 *   - help.html draws `sections` and `articles` (admins): one section or one article at a time.
 *   - the field app's Settings → Help draws `field` (the people logging), in worker wording.
 * Pages link to an article as help.html#<id>, and to a section as help.html#section/<id>. tests/help.test.js fails if a
 * link names an id that is not here. An id never changes; a retired id goes in `aliases` and points at its replacement.
 *
 * Voice: Batchstory writing for its customer's team. Concise and exact. Interface names in **bold**, as written on the page.
 * No real people, farms, prices or addresses. `field` never says "the Sheet", "Raw log", "script", "key" or "hash".
 *
 * A section: {id, title, summary}.
 * An article: {id, section, title, summary, body, related}. `group` (the section's title) is filled in below for older code.
 *   summary: one line, shown on the section page and in search results.
 *   related: ids of other articles, shown as links under the article.
 *   body: a list of blocks:
 *     'text'                        a paragraph
 *     {steps: [...]}                numbered steps
 *     {list: [...]}                 bullets
 *     {h: 'text'}                   a sub-heading inside the article
 *     {note: 'text', tone: 'warn'}  a callout (.notice); tone is 'info' (default) or 'warn'. Use sparingly.
 *     {contact: true}               the way to reach Batchstory (help.js makes it a button when the company has an address)
 *   In any text: **two stars** make bold, `backticks` make a keyboard key, {contact} is the company's support contact.
 */
(function (root) {
  'use strict';

  var sections = [
    { id: 'start', title: 'Getting started', summary: 'The admin site, signing in and your account.' },
    { id: 'production', title: 'Production', summary: 'Home, Inventory, the stage pages and Season, and how their figures are calculated.' },
    { id: 'records', title: 'Records', summary: 'Entries, labels and paper forms.' },
    { id: 'finances', title: 'Finances', summary: 'Payments for beans, advances, local sales and invoices.' },
    { id: 'exports', title: 'Exports', summary: 'QuickBooks files, the Season report and a full copy of the records.' },
    { id: 'people', title: 'People and devices', summary: 'Invitations, access, devices and shared tablets.' },
    { id: 'forms', title: 'Forms', summary: 'Work areas, questions and the answers they offer.' },
    { id: 'settings', title: 'Settings', summary: 'Company details, season, defaults, usual ranges, receipts, finance settings and the Change log.' },
    { id: 'data', title: 'Data and support', summary: 'How records are protected, backups, offline use and contacting Batchstory.' },
  ];

  var articles = [
    /* ------------------------------ Getting started ------------------------------ */
    { id: 'start', section: 'start', title: 'The admin site at a glance', summary: 'What each page in the sidebar is for.', related: ['home', 'figures', 'signing-in'], body: [
      'The sidebar has three groups. **Production** shows what the entries add up to. **Records** holds the entries themselves and everything printed or exported from them. **Admin** covers who logs, what the forms ask and the company\'s details.',
      { h: 'Production' },
      { list: [
        '**Home**: items that need attention, then where the beans are, stage by stage.',
        '**Inventory**: every stage as a table, from fermenting to batches.',
        '**Ferments**, **Roasting**, **Making**, **Trace**: one page for each stage, in the order the cocoa moves.',
        '**Season**: one season from wet beans to batches, with yields, charts and farms.',
      ] },
      { h: 'Records' },
      { list: [
        '**Entries**: everything logged in the field app. Entries are corrected or removed here.',
        '**Labels**: labels with a code that opens the full story.',
        '**Finances**: beans bought, payments, advances, local sales and invoices.',
        '**Exports**: QuickBooks files, the Season report, a full copy of the records and paper forms.',
        '**Scan a form**: adds a paper form from a photo. Shown when scanning is enabled.',
      ] },
      { h: 'Admin' },
      { list: [
        '**People**: who logs entries and who signs in.',
        '**Forms**: the questions the field app asks and the answers it offers.',
        '**Settings**: company details, season, defaults and finance settings.',
        '**Change log**: who changed people, answers and settings, and when.',
      ] },
    ] },
    { id: 'signing-in', section: 'start', title: 'Signing in and your account', summary: 'Passwords, the account menu and My profile.', related: ['admins', 'appearance', 'privacy'], body: [
      'Admins sign in with an email address and a password, on any computer. A sign-in lasts 30 days in that browser.',
      { list: [
        '**Forgot password?** on the sign-in page sends a link to the account\'s email address. The link works once, for 1 hour.',
        'Five wrong passwords in a row lock the account for 15 minutes. **Forgot password?** still works during that time.',
        'A password has at least 10 characters.',
      ] },
      { h: 'The account menu' },
      'The menu under your name holds **My profile**, **Dark mode**, **Help**, **Switch to field app** and **Sign out**.',
      { h: 'My profile' },
      { list: [
        '**Your name**: the name shown on People and in the Change log. Entries and changes already saved keep the name they were saved with.',
        '**Your email**: changing it requires the current password. A notice is sent to the previous address and other sign-ins end.',
        '**Password and sign-ins**: **Change password**, and **Sign out everywhere else…** to end every other sign-in on the account.',
      ] },
      { note: 'On a shared computer, choose **Sign out** when finished.' },
    ] },
    { id: 'appearance', section: 'start', title: 'Dark mode', summary: 'The Dark mode switch on a computer and in the field app.', related: ['signing-in'], body: [
      '**Dark mode** is a switch in the menu under your name. It follows the device\'s own setting until it is changed. Switching it back to match the device makes it follow the device again.',
      'The choice is kept separately on each computer and phone. In the field app the switch is in **Settings**. The field app starts in light mode, which is easier to read outdoors.',
    ] },
    { id: 'field-app', section: 'start', title: 'Using the field app as an admin', summary: 'Logging entries and typing in paper forms with an admin sign-in.', related: ['paper-forms', 'fixing', 'field-guide'], body: [
      'An admin uses the field app with the same sign-in. Choose **Switch to field app** in the menu under your name. Entries are saved under the admin\'s name.',
      { list: [
        '**Typing in a paper form**: a switch at the top of each form, shown to admins only. Choose who wrote the paper form and enter the date written on it. The record then shows both the writer and the admin who typed it in.',
        '**My entries**: an admin also sees **Fix on the Entries page** on an entry that has been sent.',
        'On a laptop the field app uses a wider layout. **Settings → Screen layout** changes it for that device.',
      ] },
    ] },

    /* ------------------------------ Production ------------------------------ */
    { id: 'home', section: 'production', title: 'Home', summary: 'Where the beans are, and what needs attention.', related: ['needs-a-look', 'inventory', 'links'], body: [
      '**Home** opens after sign-in. It has three parts.',
      { list: [
        '**Where the beans are**: the amount at each stage, from fermenting to batches. Select a stage to open it.',
        '**Needs attention**: work waiting for someone. Entries held for review, people who asked for a new link, repeated wrong PINs on a shared tablet, ferments due a check, ferments whose outside is still not dry after 4 days, and photos that are not being stored. Each line links to the page where it is resolved, and goes once it is done.',
        '**Recent tasting notes**: the latest notes recorded on ferments, roasts, packages and batches, with the intensities (**Cocoa high · Acidity low**) when the taster gave them.',
      ] },
      'A number beside **Entries** in the sidebar shows how many entries are held for review. A ferment due a check opens the ferment\'s page.',
      { h: 'Readings outside their usual range' },
      'A reading is not a task, so it is not listed under **Needs attention**. A reading outside its range in **Settings → Usual ranges** carries a **High** or **Low** badge on the ferment\'s page, in **All roasts** and in **All batches**, where **Readings: Outside range** lists only those rows. A ferment whose outside dried too fast says **Too fast** on its own page. The temperature charts shade **Usual for past ferments** and draw the **Usual peak** as a dashed band; the moisture charts shade the usual curve too. Peak centre temperature and days fermenting are marked only once their range is saved in Settings; until then an admin sees **Above suggested** or **Below suggested** beside them.',
      { h: 'Setting up a new company' },
      'A company set up by Batchstory starts with **Set up** and the company name as the first card on Home, for its admins only: **Company details**, **Logo** (optional), **Work areas and forms**, **Farms**, **Production defaults**, **People**, **First entry** and **QuickBooks** (optional). Each step is ticked from the records; **Work areas and forms** and **Production defaults** are ticked once they have been opened, from the card or from Settings. **Open** goes to the page for the step.',
      'When the six required steps are done, the card becomes **Setup complete.** once and is then gone for good. **⋯ → Hide checklist** removes it earlier; it does not come back. Companies that were already using the product never see it.',
    ] },
    { id: 'figures', section: 'production', title: 'How figures are calculated', summary: 'Every figure is calculated from the entries each time a page opens.', related: ['fixing', 'defaults', 'season'], body: [
      'No figure is typed in or stored. Each one is calculated from the entries every time a page opens, so every page agrees with what was logged.',
      'A figure that looks wrong points to an entry that is wrong. Correct the entry on **Entries** and every page shows the new figure.',
      { list: [
        'Weights are in lbs.',
        '**Yield** is dry weight ÷ wet weight, for finished ferments.',
        '**Bagged** is what is left to roast: the weight bagged, less the weight that has gone into the roaster.',
      ] },
    ] },
    { id: 'inventory', section: 'production', title: 'Inventory', summary: 'Stock at every stage, as tables.', related: ['figures', 'stage-pages', 'home'], body: [
      '**Inventory** shows every stage in one place.',
      { list: [
        '**By stage**: one row for each stage with the amount in it. Select a stage to list what it holds.',
        '**In progress**: ferments, roasts, packages and batches that are waiting for their next step.',
        '**Bagged, waiting to roast**: dried beans not yet roasted, by ferment.',
      ] },
      'Select a column heading to sort a table. Select a row to open its record, where it has one.',
    ] },
    { id: 'stage-pages', section: 'production', title: 'Ferments, Roasting, Making and Trace', summary: 'One page for each stage of production.', related: ['inventory', 'season', 'labels'], body: [
      { list: [
        '**Ferments**: every ferment. Select one to open its page, the same page its bag label opens: the **Trace** card, **At a glance**, the deliveries, fermentation and temperatures, drying and moisture, the roasts, and tasting notes (see **Record pages**).',
        '**Roasting**: all roasts, nib yield by roast, the ferment ledger, pallets and local use.',
        '**Making**: all batches, conching time and notes, time to the target fineness, and arrival checks.',
        '**Trace**: find any farm or lot, or start from how something tasted (see **Trace**).',
      ] },
      'Select a column heading to sort a table. Select a row to open its record, where it has one.',
    ] },
    { id: 'season', section: 'production', title: 'Season', summary: 'One season in numbers, and how to study a single ferment.', related: ['figures', 'season-report', 'current-season'], body: [
      '**Season** shows one season from wet beans to batches: the season in numbers, the quantity through each stage, yield by ferment, temperature and moisture charts, drying places compared, and deliveries by farm. Choose the season at the top of the page. **Season report (PDF)** opens the printable report.',
      { h: 'Look at one ferment' },
      { steps: [
        'Select a bar in **Yield by ferment**, or use the arrow keys and `Enter`.',
        'The page stays in place. The other charts highlight that ferment, **Compare ferments** marks the groups it belongs to, and **By farm** shows only its deliveries.',
        'Choose **Full story** for the ferment\'s page, or **Whole season** (or `Esc`) to return.',
      ] },
      'The figures at the top remain the season\'s figures, as the reference the ferment is measured against.',
      'Select a farm in **By farm** to open the farm\'s page.',
    ] },

    { id: 'trace', section: 'production', title: 'Trace', summary: 'Find a farm or a lot, start from how something tasted, and compare tasting.', related: ['record-pages', 'labels', 'figures'], body: [
      '**Trace** in the sidebar (it used to be called Batches; old links still open it) is the way into the history of anything you made. Find a lot or farm, or start from how it tasted.',
      { h: 'Search' },
      'Type in **Farm, receipt or ID**: part of a farm\'s name, a delivery\'s receipt number (for example **7F3K2A-1**), or any part of an ID. Capitals do not matter, and IDs are compared as written, so **2.1** finds 2.1 first and also 2.10. The results are grouped in the order the cocoa moves: **Farms**, **Deliveries**, **Ferments**, **Roasts**, **Packages**, **Pallets** and **Batches**, five in each group, then **Show all**. Select a result to open its page. When exactly one ID or farm name matches what you typed, `Enter` opens it. **Nothing matches** means no farm, receipt or ID contains those letters: check the ID on the label or the receipt.',
      { h: 'By tasting' },
      'While the search box is empty, **By tasting** lists every lot that has a tasting note: ferments, roasts, packages and batches together, with a **Kind** column. The best score comes first; select **Score** to put the worst first. **Score** is the average of the notes about that lot itself, out of 10; a lot with notes but no score comes last. **Flags** shows **Something off**, **Off before making**, **Arrival not OK**, **2 outside range** when that many of the lot\'s own readings are marked **High** or **Low** on its page (outside a usual range in **Settings**), and, for admins, a grey **1 outside suggested** for a reading outside a suggested range that nobody has saved yet. **Kind**, **Product**, **Flag** (including **Outside range** and **Outside suggested**) and **Flavour** narrow the list; with only one kind listed there is no **Kind** column or filter, for example every lot someone called fruity. Select a row to open the lot\'s page.',
      { h: 'Compare tasting' },
      'Tick 2 to 4 lots of one kind; once one is ticked, lots of other kinds cannot be ticked (**Compare lots of one kind.**). The bar above the list says **3 selected**. **Compare tasting** puts them side by side: the number of notes, **Average score** (with the lowest to highest under it), **Cocoa**, **Acidity**, **Bitterness** and **Astringency** (the answer given most often), the flavour words with how often each was used, and how many notes say something is off. **Print** prints the comparison. A fifth tick is refused with **Compare up to 4.**; **Clear** removes the ticks.',
      { h: 'A farm\'s page' },
      'A farm opens its own page, **Farm · full story**: one season at a time (choose **Season**, or **All seasons**), its **Deliveries**, **Wet lbs**, **Dry yield** and **Score**, a **Trace** card of everything its beans went into (the line under its heading counts the ferments), its deliveries, and the three newest tasting notes about the lots that hold its beans (**Show all** for the rest). Beans are mixed in the box, so a farm\'s dry weight is its share of the wet weight: an estimate, marked ≈. Farm names match exactly as written, so two spellings are two farms.',
      { h: 'The Trace card' },
      'The **Trace** card is the first card on every record page: a delivery, a ferment, a roast, a package, a pallet or a batch. It shows where that lot came from and where it went, from the farm to the bar, with how lots were combined and split.',
      { h: 'Diagram and List' },
      { list: [
        '**Diagram** draws five columns in this order: **Deliveries**, **Ferments**, **Roasts**, **Packages** and **Batches**. The lot itself has a dark border. Select any other box to open its own record.',
        'A dashed box such as **+ 2 other deliveries** stands for inputs that are not part of this lot, for example the other deliveries in the same ferment. Select it to list them.',
        'A long column shows 8 boxes, then **+ 14 more**. Select it to show the rest.',
        '**List** shows the same lots as two tables, **Came from** and **Went into**, with **Where now** for each: on a pallet, arrived, used in a batch, kept for local use, or finished. This is the view to use for a recall.',
        'A pallet is not a column. It is where a package is: picking a pallet picks all its packages.',
      ] },
      'The line under the heading counts what the card shows, for example **1 ferment · 2 roasts · 6 packages · 3 batches**. On a phone the card shows the list form only.',
      { h: 'Shares' },
      'Each box shows a share, such as **≈ 39%**. After the lot, it is the part of that box that came from the lot. Before it, it is the part of the lot that box supplied. Beans are mixed in the box, so a share is the lot\'s weight as a part of the whole. It is an estimate. Shells are shown, tagged **Shells**, and have no share.',
      { h: 'Print' },
      '**Print** on the card prints the card alone on A4 landscape: the diagram when **Diagram** is chosen and it fits one page, otherwise the list. Printing the whole page prints the card as its list.',
      'Trace and the farm page never show prices or payments.',
    ] },
    { id: 'record-pages', section: 'production', title: 'Record pages', summary: 'One page for each delivery, ferment, roast, package, pallet and batch.', related: ['trace', 'labels', 'defaults'], body: [
      'Every lot has a record page. A label\'s code opens the page of its bag or package, and any lot on a **Trace** card opens its own. Each page is the lot\'s **full story** (the small line above its title says so) and reads the same way: the title and its status, the **Trace** card, **At a glance**, the readings and charts, then the tasting notes. Signed in as an admin, the page opens inside the admin sidebar; a worker\'s phone and a scanned label show the plain page. The sidebar is never printed.',
      { list: [
        '**Delivery**: the farm, the date, the wet weight and the ferment it went into. A person who may see prices also gets **Payments to this payee**, which opens that payee in Finances.',
        '**Ferment**: the one page for a ferment, from its bag label, Trace and the dashboard. **At a glance** (loaded, unloaded, days fermenting, peak centre, wet and dry beans, yield, days drying, final moisture, bagged), **Deliveries** (each delivery and farm, its share and estimated dry lbs), **Fermentation** with its own facts at the top (shape, checks logged, juice, additions, ferment plan, box type), **Drying** with outside and inside dry and the drying setup at the top, the roasts and the tasting notes. Facts about questions your company does not ask are left out, and so are empty columns and checks with nothing but a date. Admins also get **Print labels**, the photos taken at checks, who logged each check (**By**) and who wrote each tasting note, and, when the dates give an impossible number of days, which entries to check.',
        '**Roast**: the ferments that went in, roasting and winnowing.',
        '**Package**: the package summary, the arrival check, its roast and the full history of its ferment.',
        '**Pallet**: when it went to the port, its packages, its weight and how many have been checked in.',
        '**Batch**: the story of the batch from the bar back to the farm.',
      ] },
      { h: 'Low and High' },
      'A reading outside its usual range shows **Low** or **High** beside it, for example a roast at 172 °C. A reading inside the range shows nothing. The ranges are the ones in **Settings**; hold the pointer on the word to see the range. Two ranges are suggestions until an admin saves them: peak centre temperature and days fermenting. Until then they show only to admins, as **Above suggested** or **Below suggested**.',
      { h: 'Charts' },
      'The temperature and moisture charts shade **Usual for past ferments**: the middle 80% of the last 20 finished ferments, day by day. It appears once 8 ferments have a reading on a day. The temperature chart also marks the usual peak range.',
      'Point at a dot, or move to it with `Tab`, to read it under the chart: **Centre 47.5 °C (46.0, 47.5, 49.0) · Nov 14, 2:30 pm · day 3**. The figure is the average of the readings at that check, listed in brackets.',
      { h: 'Tasting notes' },
      'A note that has the four intensities shows them on one line after the flavour words, for example **Cocoa high · Acidity low · Bitterness medium · Astringency low**.',
      'Record pages never show prices or payments, and work with no connection from the last copy on the device, for up to 7 days.',
    ] },

    { id: 'readings', section: 'production', title: 'Low and High readings on the phone', summary: 'How the field app marks a reading outside its usual range.', related: ['defaults', 'figures', 'field-app'], body: [
      'When a worker types a reading and leaves the box, the field app compares it with the usual range for that reading. Outside it, the box turns amber and a line says so under it, for example **High. Usual 8 to 25 °Bx.** or **High. Usually up to 120 hours.**',
      'At **Save**, the same readings are listed under **Check before saving**, with the name in front: **Brix: high. Usual 8 to 25 °Bx.** **Save anyway** saves the entry exactly as typed; **Go back** returns to the form. A usual range never stops an entry.',
      { list: [
        'Readings with a usual range: Brix, tent temperature and humidity, final moisture (it follows **Target moisture**), roast max temperature and roast time, fineness (target and reached), conching temperature and conching time.',
        'Peak centre temperature and days fermenting are checked on the phone only once an admin has saved a range for them. The centre temperature is judged on the average of the probe readings, and only when it is high: a low centre is normal early in a ferment.',
        'A number that cannot be right (a Brix of 45) is still refused, with **Outside the allowed range.** That limit is fixed and is not a usual range.',
      ] },
      'Phones use the ranges they last received, so a change reaches them the next time they refresh.',
    ] },
    /* ------------------------------ Records ------------------------------ */
    { id: 'fixing', section: 'records', title: 'Correct or remove an entry', summary: 'Change a value or remove an entry on the Entries page.', related: ['needs-a-look', 'figures', 'data-safety'], body: [
      '**Entries** lists everything logged in the field app, newest first. Search, or filter by form, area, person, status and time.',
      { h: 'Correct a value' },
      { steps: [
        'Open **Entries** and find the entry.',
        'Open it and choose **Edit**. Change the value, then choose **Save changes**.',
        'Review the list of changes and choose **Yes, save**.',
      ] },
      'A correction is saved immediately. The entry keeps a record of who made the change, when, and the previous value.',
      { h: 'Remove an entry' },
      { steps: [
        'Open the entry and choose **Remove this entry…** to list what will be removed.',
        'Review the list, then choose **Yes, remove**.',
      ] },
      'A word-for-word copy of everything removed is kept. Removing a new ferment removes the whole ferment, including its deliveries, checks and drying records.',
      { h: 'Limits' },
      { list: [
        'IDs and calculated columns cannot be changed.',
        'If a value changed after the page was opened, the correction is refused. Reload the page and try again.',
        'A delivery already exported to QuickBooks shows a warning first. Make the same change in QuickBooks.',
        'A delivery in a QuickBooks Desktop journal entry for an advance shows a note first. The next Desktop file corrects that journal entry; nothing is changed by hand in QuickBooks.',
        'Changing the amount or the person paid of a delivery that is already paid for, or moving a delivery to someone already paid in full, asks **Save this change to a paid delivery?** first, here and in the QuickBooks export\'s **Fix** panel. The payment stays as recorded, and the balance owed changes.',
        'An ID that has been removed is never issued again.',
      ] },
      'To list every entry that uses a given answer, select the count beside that answer on **Forms**.',
    ] },
    { id: 'needs-a-look', section: 'records', title: 'Entries held for review', summary: 'What “Needs a look” means and how to resolve it.', related: ['fixing', 'home', 'data-safety', 'contact'], body: [
      'An entry that arrives but cannot be filed is held. Nothing from it is saved to the records, and nothing is lost: the full entry is kept. It is marked **Needs a look** on **Entries**, listed under **Needs attention** on **Home**, and shown with the same words on the phone that sent it.',
      { h: 'Common reasons' },
      { list: [
        'The ID is already in the records: the same entry sent twice, or two phones without a connection that gave a ferment, roast, package or batch the same ID.',
        'The entry refers to an ID that is not in the records: it was mistyped, or it was removed.',
        'The person sent a form outside the work areas set for them on **People**.',
        'Saving was interrupted, so part of the entry may have been saved.',
      ] },
      { h: 'Resolve it' },
      { steps: [
        'Open **Entries**. Held entries are at the top, under the heading **Needs a look**.',
        'Open the entry. It states the reason and what to do next, and shows what the entry holds.',
        'Follow that advice. If the entry was a mistake or a test, remove it. Some entries must not be logged again, because part of them was already saved; the advice says so.',
      ] },
      'If the advice does not resolve it, contact Batchstory. The held entry stays in place until then.',
    ] },
    { id: 'labels', section: 'records', title: 'Print labels', summary: 'Labels for bags and packages, with a code that opens the full story.', related: ['defaults', 'stage-pages', 'batchstory'], body: [
      { steps: [
        'Open **Labels** and choose what to print: **Bags of dry beans (one ferment)**, **All packages of one roast** or **One package**.',
        'Set the number of labels and **Copies of each label**.',
        'Choose the **Label size**: Letter paper with 6 labels per page, Letter paper with 10 labels per page (2 × 4 in), or a 4 × 6 in label printer. The preview is shown at printed size.',
        'Choose **Print**. In the print window turn off any fit-to-page option, so the labels keep their size.',
      ] },
      'Each label has ruled lines for handwriting: the dry weight on a bag, and notes.',
      'The code opens the history of that batch on any phone connected to the company: farms, fermentation, drying, roasting and packing. Prices are never shown.',
      { note: 'On an iPhone the camera opens a label\'s code in Safari, which keeps its own copy of the app. Open the person\'s link once in Safari as well.' },
    ] },
    { id: 'scan', section: 'records', title: 'Scan a form', summary: 'Add a paper form from a photo, or type it in.', related: ['paper-forms', 'privacy', 'batchstory'], body: [
      '**Scan a form** reads a photo of a completed paper form. The answers are reviewed before anything is saved. Scanning is enabled by Batchstory and is available to admins signed in with their own email and password.',
      { steps: [
        'Open **Scan a form**. Under **Upload scanned paper form**, choose **Choose photo or PDF**. On a phone this opens the camera.',
        'The form is recognised from the square code at its top right, and reading starts automatically.',
        'Review the answers against the photo. Answers marked **Check this** were unclear on the paper.',
        'Save. Nothing is saved to the records before this step.',
      ] },
      { list: [
        '**The form is not recognised**: choose **Take the photo again**, **Choose the form yourself** or **Type this form in instead**.',
        '**No photo**: under **Or type it in**, choose **Choose a form to type in** and enter the answers.',
        '**Unfinished scans** wait under **Review scan and save data**, on that device only.',
        'Forms printed before codes were added have no code. Print them again from **Exports → Paper forms**.',
        '**A PDF** from a scanner: its first page is read. With more pages, the page says **Only the first page is read.** A PDF a program made (with no picture of the page), or a protected one, cannot be read: save the scan as a JPEG and upload that.',
      ] },
      { h: 'Paper photos from phones' },
      'With **Photo of a paper form** turned on (**Forms → Every area**), a worker can photograph a completed paper form in the field app. It works with no connection and is sent later. Nothing is added to the records until an admin checks it here.',
      { steps: [
        'Open **Scan a form**. The photos wait under **From phones**, with the form (when its code could be read), who sent it and when. Home shows **1 paper form to check** under Needs attention.',
        'Choose **Check**. The photo opens under **Upload scanned paper form** and goes the same way as an upload: the code is read, the answers are suggested, and the form opens beside the photo.',
        'Review and **Save**. The record says who wrote the paper, whose phone sent the photo and who typed it in: "Ann (paper, photo from Ben, typed in by Jake)". The photo then leaves the list. A photo can be saved only once.',
      ] },
      { list: [
        '**Set aside…** (⋯ on the row): choose a reason (**Photographed twice**, **Not a form**, **Can\'t be read** or **Other**). The photo leaves the list and is kept; nothing is deleted.',
        '**The same paper photographed twice**: check one and set the other aside.',
        '**Photo not received yet**: the entry came from a phone a day ago, but its photo has not arrived. It may still be on the phone (for example, sent on Wi-Fi only). Ask the worker; set it aside (**Photo never arrived**) if it is lost. If the photo arrives later, it comes back on the list with **Check** and the note **Arrived after being set aside**.',
        '**Needs a look** on a row: a save from that photo on this computer was held. Fix it on the **Entries** page.',
        'With scanning not enabled, the photos still wait here: **Check** opens the form beside the photo to type in.',
        'Photo of a paper form needs photos to be enabled for the company (Batchstory). Without them, phones do not show it, and **Forms** says so.',
      ] },
      { note: 'The photo is sent to an outside reading service to be read. A company can scan up to 60 forms a day; after that, type the form in.' },
    ] },
    { id: 'paper-forms', section: 'records', title: 'Paper forms', summary: 'Print the forms for a day without phones, and enter them later.', related: ['scan', 'field-app', 'track'], body: [
      'Paper forms carry the same questions as the field app, one form per task. Questions that are turned off on **Forms** are left off the paper.',
      { steps: [
        'Open **Exports** and choose **Paper forms**.',
        'Select the forms to print, then choose **Print**.',
        'Enter each completed form later, with the date written on the paper.',
      ] },
      { h: 'Entering a completed form' },
      { list: [
        '**Scan a form** reads a photo or PDF of the paper, when scanning is enabled.',
        'A worker photographs it with **Photo of a paper form**, when it is turned on: an admin checks it on **Scan a form**, under **From phones**.',
        'In the field app, an admin turns on **Typing in a paper form** at the top of the form, chooses who wrote it and types the answers.',
      ] },
    ] },

    /* ------------------------------ Finances ------------------------------ */
    { id: 'farmer-receipt', section: 'records', title: 'Delivery receipts on the phone', summary: 'The receipt a worker shows or sends to the farmer after a delivery.', related: ['money-access', 'statements', 'tablets'], body: [
      'After a worker saves **New ferment** or **Add beans**, the field app shows a **Delivery receipt**: the farm, who is paid, the date and time, the weight in large figures, the buckets, a receipt number, the ferment and who weighed the beans. A New ferment with several deliveries lists them first, each with **Show receipt**.',
      { list: [
        '**Share** opens the phone\'s own share sheet (WhatsApp, Messages and others) with the same facts as text. The worker chooses the farmer there. Batchstory never asks for, keeps or sends to a farmer\'s phone number. It works with no connection: the message goes when the phone has signal.',
        '**Show to farmer** shows only the receipt, larger, so the farmer can check the weight before leaving. **Close** brings the buttons back.',
        '**Done** goes back. The receipt can be shown again from **My entries → Show receipt**.',
        'On a device with no share sheet, **Copy** and **Text message** take its place.',
      ] },
      'The entry is kept on the phone before the receipt appears. Leaving the receipt, or the phone running out of battery, loses nothing.',
      { h: 'Price and amount' },
      'With **Show amounts on receipts** on (Settings → Delivery receipts), the receipt shows the price per lb and the amount typed for that delivery, also to a worker who cannot see money: it is what that worker just entered. It never shows a balance, other deliveries or payments. With it off, the receipt reads **Payment: On your statement**. Own beans (no **Pay to** and no price) have no payment line. The balance is on the farmer statement printed from Finances.',
      { h: 'The receipt number' },
      'A number like **7F3K2A-1**: the first six characters of the entry, a dash, and the delivery\'s place in it. It never changes. Type the receipt number into the search on the **Entries** page to find the entry. The receipt printed from Finances carries the same number.',
      'No receipt is offered for a paper form typed in or scanned (the farmer is not there), or while **Receipt after each delivery** is off. On a shared tablet, each person sees only the receipts of their own turn.',
    ] },
    { id: 'finances', section: 'finances', title: 'Payments for beans', summary: 'Balances by payee, Mark paid, cancelling a payment and All records.', related: ['advances', 'paid-on-the-spot', 'delivery-receipts', 'money-access'], body: [
      '**Finances → Payments** has one row for each payee in the chosen season: deliveries, **Beans bought**, **Paid**, **Balance owed** and the last payment. A balance of zero reads **Settled**. Select a name to open that payee\'s panel: the figures, **Mark paid**, then the **Timeline**.',
      { h: 'Timeline' },
      'The **Timeline** lists the payee\'s bean purchases, payments and advances for the season, newest first. **Balance** is what is owed after each record, so the top row equals **Balance owed**. A payment or an advance shows as a minus amount. A cancelled record stays at its date, struck through, and does not change the balance.',
      { list: [
        '**⋯** at the top of the panel holds **Record an advance…** and **Print statement**.',
        '**⋯** on a bean purchase holds **Open receipt**: the delivery\'s receipt, to send to the farmer or print. See **Delivery receipts**.',
        'A payee opened from **All records** shows the season of that record, and **Mark paid** there records the payment in that season.',
      ] },
      { h: 'Record a payment' },
      { steps: [
        'Choose **Mark paid** on the payee\'s row, or in the payee\'s panel.',
        'Check the date and the amount. The amount starts at the balance owed and can be changed for a part payment. A check number, a note and the deliveries covered are optional.',
        'Confirm. The payment is recorded once, even if the button is pressed again after a lost connection.',
      ] },
      { list: [
        '**Opening balances**: only payments recorded here are counted. For a payee paid before Finances was in use, record that payment once with its real date.',
        '**Overpaid**: paying more than the balance asks for a second confirmation, and the payee then shows **Overpaid**.',
        '**Paid on the spot**: deliveries marked paid on the delivery form are listed above the table until an admin chooses **Mark paid**. See **Paid on the spot**.',
        '**Cancel a payment**: choose **⋯ → Cancel this payment…** on its row in the **Timeline** and give a reason. The payment stays in the list, struck through, and no longer counts. Nothing is deleted.',
      ] },
      'Payments are recorded and cancelled only by an admin signed in with their own email and password.',
      { h: 'All records' },
      '**Finances → All records** lists every bean purchase, payment, advance, local sale and invoice, from every season and year, newest first. Cancelled records stay in the list, struck through, with who cancelled them and why.',
      { list: [
        '**Filters**: type, person, season or year, status and currency. **Paid** and **Not paid** apply to local sales and invoices.',
        '**Open a record**: a bean purchase, payment or advance opens that payee\'s panel for its season. A local sale opens **Local sales**, and an invoice opens **Invoices**.',
        'Nothing is recorded or changed on **All records**. Record and cancel on the tab that owns the record.',
      ] },
    ] },
    { id: 'advances', section: 'finances', title: 'Advances', summary: 'Prepayments for beans still to be delivered.', related: ['finances', 'statements', 'quickbooks', 'quickbooks-desktop'], body: [
      'An advance is a prepayment for beans still to come. It is set against the beans that payee delivers: Balance owed = Beans bought − Paid − Advanced.',
      { steps: [
        'For a payee with deliveries this season, open their name, then choose **⋯ → Record an advance…** in their panel.',
        'For a payee with no deliveries yet, choose **⋯ → Record an advance…** at the top of the page and enter the name exactly as it will appear on their deliveries.',
      ] },
      'Until the beans cover it, the balance reads **Advance** with the amount. To correct a mistake, choose **⋯ → Cancel this advance…** and give a reason.',
      { h: 'In QuickBooks' },
      'The **QuickBooks Desktop** Grenada file records each advance as a check to **Advances to farmers**. When that payee\'s beans arrive, a journal entry moves the amount to the beans account: the smaller of what is left of the advance and what checks have not already paid for that delivery, oldest advance first. Your accountant still has to confirm this way of recording advances.',
      'If a delivery changes after its journal entry went into QuickBooks (more beans, fewer, removed, or another payee), the next Desktop file adds a correcting journal entry, whatever dates you choose. Nothing is changed by hand in QuickBooks.',
      'The **QuickBooks Online** file has bills for deliveries only. Enter advances there by hand.',
      'Once an advance is set against beans in a Desktop file, it cannot be cancelled here. Ask your accountant to void those journal entries first.',
    ] },
    { id: 'paid-on-the-spot', section: 'finances', title: 'Paid on the spot', summary: 'Deliveries marked paid on the delivery form, and turning them into payments.', related: ['finances', 'track', 'statements'], body: [
      '**Paid on the spot** is a Yes / No question on each delivery, for a farmer paid in cash at the delivery. It is on unless it is switched off in **Forms**, for **New ferment** and **Add beans**.',
      'A Yes records nothing on **Finances** by itself. The delivery is listed under **Paid on the spot** above the **Payments** table until an admin marks it paid.',
      { steps: [
        'Choose **Mark paid** on the row. The payment is recorded at once: the delivery\'s date and amount, with the note "Paid on the spot".',
        'To take it back, choose **Undo** in the message that follows. The payment is cancelled with the reason "Undone after Mark paid" and stays listed, struck through.',
      ] },
      { list: [
        'If the delivery is more than the balance owed, the row asks first: **Cancel** or **Mark paid**.',
        'A delivery leaves the list once a payment names it, or once the payee is paid in full.',
        'The delivery shows **Paid on the spot** in the payee\'s **Timeline** and on **All records**. Statements never show it.',
        'Workers who answer it do not see prices or payments.',
      ] },
    ] },
    { id: 'local-sales', section: 'finances', title: 'Local sales', summary: 'Sales of nibs, shells or juice, and marking them paid.', related: ['finances', 'answers', 'quickbooks-desktop'], body: [
      '**Finances → Local sales** records money coming in from products sold locally. Choose the year at the top of the page.',
      { steps: [
        'Choose **Add a sale**.',
        'Enter the date, the item and unit, the quantity and the buyer. With a price per unit the total is calculated; without one, enter the total.',
        'State whether it has been paid, and confirm.',
      ] },
      { list: [
        '**When payment arrives**: choose **⋯ → Mark as paid…** on the sale and enter the date.',
        '**Cancel a sale**: choose **⋯ → Cancel this sale…** and give a reason. The sale stays listed, struck through, and no longer counts.',
        '**Items and units**: the answers offered on **Add a sale** are edited from the **⋯** menu: **Sale items…** and **Units…**.',
      ] },
      { note: 'A sale does not reduce stock. Record the product leaving with the **Local use** form in the field app.' },
    ] },
    { id: 'invoices', section: 'finances', title: 'Invoices', summary: 'Invoice a shipped pallet, or make an invoice by hand.', related: ['finance-settings', 'local-sales', 'quickbooks-desktop'], body: [
      '**Finances → Invoices** bills each shipped pallet: the weight of nibs on the pallet × the price per lb. Shells on the pallet are listed at no charge. The price, sender, recipient and terms are set under **Settings → Invoices**.',
      { h: 'Invoice a pallet' },
      { steps: [
        '**To invoice** lists every shipped pallet without an invoice. Choose **Make invoice…** on a pallet.',
        'Check the packages, the date and the price. Up to three further lines, such as freight, can be added.',
        'Confirm. Select the invoice number to open the printable invoice, then choose **Print / Save as PDF**.',
      ] },
      { list: [
        '**New invoice…** makes an invoice by hand, for a pallet that was not recorded in the app. It uses the same numbering, sender, recipient and terms.',
        '**When payment arrives**: choose **⋯ → Mark as paid…** on the invoice.',
        '**Cancel**: choose **⋯ → Cancel…** and give a reason. The pallet can then be invoiced again. A paid invoice cannot be cancelled; contact Batchstory.',
        '**Pallet changed since**: a package or weight changed after the invoice was made. The invoice keeps what it billed. Cancel it and make a new one to bill the new weights.',
      ] },
      'Invoice numbers are never reused. A pallet with an invoice cannot be removed on **Entries** until the invoice is cancelled.',
    ] },
    { id: 'statements', section: 'finances', title: 'Farmer statements', summary: 'One page per person: deliveries, advances, payments and the balance.', related: ['finances', 'advances', 'delivery-receipts'], body: [
      'A statement shows one person\'s season in EC$: **Beans bought**, **Advanced** (only with an advance), **Paid** and **Balance owed**, then their deliveries, advances and payments.',
      { steps: [
        'For one person, open their name on **Finances → Payments** and choose **⋯ → Print statement**. For everyone in the season, choose **⋯ → Print statements** at the top of **Payments**, or **Farmer statements** on the **Season report**.',
        'With everyone, open **People** to untick anyone who should not get a page.',
        'Choose **Print**. To keep a file, select “Save as PDF” in the print window.',
      ] },
      { list: [
        'Each person starts on a new page. A long statement continues on the next page with its table headings.',
        'Deliveries show the date, delivery, ferment, wet lbs, price per lb and amount, and the farm when it is not the person paid. Advances and payments show the date, check number and amount.',
        'Cancelled payments and advances, payment notes and who recorded a payment are never printed.',
        'A balance below zero reads **Advanced, beans still to come** or **Overpaid**.',
      ] },
      'Statements show prices and payments. Give each farmer only their own page.',
    ] },
    { id: 'delivery-receipts', section: 'finances', title: 'Delivery receipts', summary: 'Send or print a receipt for one delivery.', related: ['statements', 'finances', 'money-access'], body: [
      'A delivery receipt shows one delivery: the farm, who is paid, the date, the wet lbs and buckets, the price per lb and the amount, the delivery and ferment, and who recorded it. With **Show amounts on receipts** off (Settings → Delivery receipts), it shows **Payment: On your statement** instead of the price and amount, as on the phone.',
      { steps: [
        'Open the payee\'s name on **Finances → Payments**.',
        'In the **Timeline**, choose **⋯ → Open receipt** on the bean purchase. The receipt opens in a new tab.',
        'To send it to the farmer, choose **Share** (on a phone or tablet), or **Copy text** and paste it into a message. **⋯** also holds **Email**, and **Text message** on a touch screen. They open your own email or messages app with the receipt\'s words, and you choose who gets it.',
        'To print, choose **Print or save as PDF**. To keep a file, select “Save as PDF” in the print window.',
      ] },
      { list: [
        '**Receipt number**, such as `7F3K2A-1`: the number on the phone\'s receipt, for a delivery sent from a phone. A delivery with no entry ID has none. Type it into the search on **Entries** to find the entry.',
        'A delivery with no amount (own beans) shows the weight only.',
        'The words sent are the same as the phone\'s receipt for that delivery, without the time.',
        'Several receipts open together offer **Print or save as PDF** only. Two fit on one printed page.',
        'Payments, the balance and notes are never on a receipt. For the balance, print the person\'s statement. See **Farmer statements**.',
      ] },
      'Receipts show prices. They open only for admins and people with **Can see prices and payments**.',
    ] },
    { id: 'money-access', section: 'finances', title: 'Who sees prices and payments', summary: 'How access to financial information is controlled.', related: ['people', 'privacy', 'season-report'], body: [
      'Prices, payments and payee names are shown only to admins and to people with **Can see prices and payments** ticked on **People**. Anyone else never sees them, on any page or device. A worker can still enter a price on a form.',
      { list: [
        '**Finances**, including **All records**, **Farmer statements**, **Delivery receipts** and the **Season report** open only for people with this access.',
        'Payments, sales and invoices are recorded only by an admin signed in with their own email and password. Others with access can view.',
        'The **Season report**, farmer statements and **Export everything** contain prices and payments. Store these files privately.',
        'Labels and the full story pages never show prices.',
      ] },
    ] },

    /* ------------------------------ Exports ------------------------------ */
    { id: 'quickbooks', section: 'exports', title: 'QuickBooks Online export', summary: 'A file of bills, one for each delivery with a payee.', related: ['quickbooks-desktop', 'finance-settings', 'fixing'], body: [
      'The export produces a file of bills for QuickBooks Online: one bill for each delivery that has a **Paid to** name, an amount and a date.',
      { steps: [
        'Open **Exports** and expand **Export for QuickBooks**. With no dates chosen, it lists every delivery not yet exported.',
        'Check the list under the bills for paid deliveries that are left out. Choose **Fix**, then **Edit**, complete what is missing and confirm. The delivery moves into the bills.',
        'Choose **Download file**. Each delivery in the file is marked as exported and left out of the next file.',
        'In QuickBooks, go to Settings → Import data → Bills and choose the file. Tick “Add new suppliers that don\'t already exist”.',
      ] },
      { list: [
        'Deliveries with nobody paid are the company\'s own beans. They are counted, never billed.',
        'A delivery keeps its bill number permanently. If a delivery is changed after export, the page shows a warning: make the same change in QuickBooks.',
        '**Include deliveries I already exported** adds them to the file again. Importing them twice records them twice in QuickBooks.',
        'More than 100 bills are split into several numbered files. Download each one.',
        'The expense account, tax code, date format, bill number prefix and currency are set under **Settings → QuickBooks**.',
      ] },
      { h: 'Currency' },
      'If QuickBooks uses one currency, the file has no Currency column and every bill is in that currency. If QuickBooks has several currencies turned on, choose **QuickBooks uses several currencies** and select the one currency bean payments are recorded in. Every bill then states that currency.',
      'The file never sets an exchange rate. With several currencies, QuickBooks applies its own rate for each bill\'s date.',
    ] },
    { id: 'quickbooks-desktop', section: 'exports', title: 'QuickBooks Desktop files', summary: 'Import files of checks, journal entries, sales receipts and bills, one per company file.', related: ['quickbooks', 'finance-settings', 'finances', 'invoices'], body: [
      'For books kept in QuickBooks Desktop, **Exports** offers **QuickBooks Desktop files**: one import file (IIF) for each company file.',
      { list: [
        'A **check** for each payment recorded with **Mark paid**.',
        'A **check** to **Advances to farmers** for each advance, and a **journal entry** that sets it against the payee\'s beans when they arrive, for the part checks have not paid. If the delivery changes later, the next file adds a correcting journal entry.',
        'A **sales receipt** for each local sale that has been marked paid.',
        'A **bill** for each invoice, in the books of the company that receives it.',
        'An **invoice** for each pallet invoice in the books of the company that sends it, only when **Settings → QuickBooks** is set that way.',
      ] },
      'Records that cannot be exported are listed under **Enter these by hand in QuickBooks**. **Names required in QuickBooks** lists the accounts and names that must already exist, spelled exactly.',
      'With a **From** date, records dated earlier and not yet exported are listed under **Left out**. Corrections to journal entries already exported are always in the next file.',
      { h: 'First use' },
      { steps: [
        'Choose the **Company file**.',
        'Choose **Download a test file** and import it into a copy of the company file. It holds sample records marked TEST, and nothing is marked as exported. **Accountant\'s guide (print)**, under the card, describes each check.',
        'When the copy looks right, choose **Download and mark as exported**.',
      ] },
      { note: 'Use either the QuickBooks Online file or the Desktop files for one set of books, never both. QuickBooks does not detect a file imported twice, and an import cannot be undone. A lost download is available again under **Earlier files**.', tone: 'warn' },
    ] },
    { id: 'season-report', section: 'exports', title: 'Season report', summary: 'A printable summary of a season.', related: ['season', 'statements', 'money-access'], body: [
      'The **Season report** summarises one season for printing or saving as a PDF.',
      { steps: [
        'Open **Exports** and choose **Season report**, or choose **Season report (PDF)** on **Season**.',
        'Choose the season and the paper size.',
        'Choose **Print / Save as PDF**. To save a file, select “Save as PDF” in the print window.',
      ] },
      'For a page per farmer with their payments and balance, choose **Farmer statements** beside the season.',
      'The report shows prices and payments. It opens only for admins and people with **Can see prices and payments**. Store the PDF privately.',
    ] },
    { id: 'exports', section: 'exports', title: 'Export everything', summary: 'One file with every record, on demand.', related: ['backups', 'money-access', 'paper-forms'], body: [
      '**Export everything** on **Exports** downloads every record in one file, prices and payments included. Passwords, links and sign-ins are never included.',
      { list: [
        'It is available to an admin signed in with their own email and password.',
        'It remains available while a company is paused.',
        'Store the file privately.',
      ] },
      'A backup is made every night. **Export everything** provides a full copy at any time. No copy is sent by email.',
    ] },

    /* ------------------------------ People and devices ------------------------------ */
    { id: 'people', section: 'people', title: 'Invite a person and set their access', summary: 'Invitations, work areas and what each person can see.', related: ['links', 'admins', 'money-access'], body: [
      { steps: [
        'Open **People** and choose **Invite person**.',
        'Enter the name, and an email address if the person has one.',
        'Tick the work they do: **Fermentation**, **Roasting**, **Making**. Their phone shows only those forms.',
        'Under **Send the link by**, choose **WhatsApp**, **QR code**, **Copy link** or **Email**, then send the invitation. **Email** requires an address. **WhatsApp** opens on this phone or computer with the message written: choose the person and send it.',
      ] },
      'The link is shown once and works for 7 days. Entries from that device are saved under the person\'s name.',
      { h: 'Access' },
      { list: [
        '**Admin**: can open the admin site, correct entries and change settings. An admin signs in with an email address and a password, so an email address is required.',
        '**Can see prices and payments**: without this, a person never sees a price, a payment or a payee.',
      ] },
      { h: 'Change or stop someone' },
      { list: [
        'Choose **⋯ → Edit** on the person\'s row to change their name, email or work areas. Their phone updates the next time it sends. Entries already saved keep the earlier name.',
        'Choose **⋯ → Switch off…** to stop a person. Their phone keeps any entries it has not sent. The person moves to the **Switched off** tab.',
      ] },
    ] },
    { id: 'admins', section: 'people', title: 'Admin accounts', summary: 'Adding an admin, password links and changing an admin\'s email.', related: ['signing-in', 'people', 'privacy'], body: [
      'An admin signed in with their own email and password can invite another admin, or make an existing person an admin with **Edit**.',
      { list: [
        'A new admin receives an email with a link to choose a password. The link works once, for 48 hours.',
        '**Send password link** on an admin\'s row sends a new link to that admin\'s own inbox. The link is not shown to anyone else.',
        'Making a worker an admin ends their phone\'s link. Entries not yet sent stay on the phone.',
        'Removing **Admin** from a person ends their password and signs them out everywhere.',
        'An admin cannot switch off their own account, and the last admin able to sign in cannot be switched off.',
      ] },
      { h: 'Changing another admin\'s email' },
      'Only the admin concerned can change their own email immediately, under **My profile**. A change requested by someone else is delayed so that it can be stopped.',
      { steps: [
        'Choose **⋯ → Change email…** on the admin\'s row.',
        'Nothing changes for 48 hours. The admin concerned and every other admin are notified by email, and any admin can cancel the request.',
        'After 48 hours the change takes effect. The previous address receives an undo link that works for 7 days.',
      ] },
    ] },
    { id: 'links', section: 'people', title: 'Links, devices and lost phones', summary: 'Adding a device, replacing a link and switching off a lost phone.', related: ['people', 'tablets', 'shared-links', 'offline'], body: [
      'Each person has their own link, and one link connects one device. A person can use up to five devices.',
      { list: [
        '**Another device**: the person opens **Settings → Your devices → Add another device** on a device that already works, then scans the code with the new device or types it in. The code works once, for 15 minutes.',
        '**A lost link**: a link cannot be looked up. Choose **⋯ → Send a new link** on the person\'s row, then **For a new device**.',
        '**A lost phone**: open the person and switch that device off, or choose **Send a new link** and **To replace a lost one**. Their other devices keep working. The person can also do this from another of their devices: choose **⋯ → Not mine any more** on it.',
        '**An expired link**: the phone offers **Ask for a new invite**. Admins receive an email and a line under **Needs attention** on **Home**. Choose **Resend invite**.',
      ] },
      'The person\'s panel lists each device with when it was added, when it was last seen and whether it is on.',
    ] },
    { id: 'tablets', section: 'people', title: 'Shared tablets and PINs', summary: 'One tablet used in turns by several people.', related: ['links', 'people', 'home'], body: [
      'A shared tablet is used in turns by several people, for example in a factory. Each person identifies themselves with a PIN.',
      { h: 'Set up a tablet' },
      { steps: [
        'On **People → Shared devices**, choose **Add a shared device**. Set its name, its work areas and when a turn ends.',
        'Open the link shown on the tablet. It works once, for 24 hours.',
        'Each person chooses a PIN on their own phone under **Settings → PIN for shared tablets**. For a person without a phone, choose **Make a first-time code** in their panel on **People**.',
      ] },
      { h: 'In use' },
      'The tablet opens on “Who\'s using this?”. A turn ends when the person taps **Switch**, after the set time without a tap, and at the end of the day. Nothing is lost when a turn ends, and each entry is saved under the person who made it.',
      { list: [
        'After three wrong PINs there is a short wait, for that person on that tablet only.',
        '**Reset PIN** on **People** stops a person\'s PIN on every tablet. PINs are never shown to anyone.',
        'Set a screen lock on the tablet. If the tablet is lost, choose **Switch off** and **Forget PIN checks on this tablet**.',
      ] },
    ] },
    { id: 'shared-links', section: 'people', title: 'Retire shared links', summary: 'Moving from one shared link to a personal link for each person.', related: ['people', 'links', 'privacy'], body: [
      'Companies set up before personal links may still have phones on a shared link. **People → Shared links** shows whether shared links are in use and retires them. The tab is there only while the shared links are on.',
      { steps: [
        'Give each person their own link. On each phone, wait until every entry has been sent, then open the personal link.',
        'When every phone has a personal link, retire the shared links on **People → Shared links**.',
      ] },
      'A phone still on a shared link stops sending until it has a personal link. Nothing on it is lost. Personal links are not affected. Once retired, the Shared links tab goes; the shared links can be turned on again from the Sheet menu (**Owner tools → Switch shared links back on**) or by Batchstory, and the tab comes back.',
    ] },

    /* ------------------------------ Forms ------------------------------ */
    { id: 'track', section: 'forms', title: 'Work areas and questions', summary: 'Choose which areas, forms and questions the field app shows.', related: ['answers', 'phones-update', 'paper-forms'], body: [
      '**Forms** controls what the field app asks.',
      { list: [
        '**Work areas**: turn off an area that is not used, and its forms leave the field app. Nothing is deleted; turning the area on again restores its forms and records. At least one area stays on. **View forms** shows the questions for that area.',
        '**Questions**: choose a form to list its questions in the order of the paper form. Turn off the questions that are not recorded, then choose **Save**. They leave the phones and the paper forms.',
        '**Required**: a question marked **Required** is always asked. The information icon beside it gives the reason.',
        'A question that depends on another sits beneath it and is turned on and off with it.',
      ] },
      'Turning a question off never changes entries already saved.',
    ] },
    { id: 'tasting', section: 'forms', title: 'Tasting notes', summary: 'What a tasting note asks, and in what order.', related: ['track', 'paper-forms', 'stage-pages'], body: [
      'A tasting note is about one ferment, roast, package or chocolate batch. The form is in two parts, so the description is written before the score:',
      { list: [
        '**What it tastes like**: **Flavour words**, then **Cocoa**, **Acidity**, **Bitterness** and **Astringency** (each **Low**, **Medium** or **High**), then **Is something off?**.',
        '**Score**: **Overall score**, 1 to 10 in half steps. 1 is poor, 10 is perfect. It can be left empty.',
      ] },
      'The four intensities are on unless they are switched off in **Forms**. Their three answers are fixed, so notes can be compared across lots. The overall score is saved in the same column as always.',
      'The paper form asks the questions in the same order, with three boxes to tick for each intensity. A paper printed before this order is still read as it was printed.',
    ] },
    { id: 'answers', section: 'forms', title: 'Answers offered by a question', summary: 'Add, reorder and review the answers a question offers.', related: ['answers-rename', 'answers-archive', 'answers-meaning', 'phones-update'], body: [
      'Select the answers count beside a question, for example **7 answers ›**, to open its answers. **No answers ›** means the list is empty, and the question is hidden in the field app until it has an answer.',
      { list: [
        '**Add**: type the answer in the box at the top and press `Enter`.',
        '**Order**: choose **⋯ → Move up** or **Move down**. Phones offer the answers in this order.',
        '**Rename, archive or delete**: the **⋯** menu on the answer offers **Rename…**, and **Archive** or **Delete**.',
        '**Usage**: the count beside an answer, for example **3 entries**, opens those entries on **Entries**.',
        '**Fixed answers**: answers shown with a lock cannot be changed, because the app depends on those exact options. The information icon gives the reason.',
      ] },
      'Each change is saved on its own, immediately.',
    ] },
    { id: 'answers-rename', section: 'forms', title: 'Rename an answer', summary: 'Correct a name everywhere, including past entries.', related: ['answers', 'answers-archive', 'change-log'], body: [
      '**Rename…** corrects a name everywhere, including past entries.',
      { steps: [
        'Choose **⋯ → Rename…** on the answer and enter the new name.',
        'Choose **Check**. The page states how many entries will change.',
        'Confirm. **Undo** is offered immediately afterwards and restores the entries that have not been changed since.',
      ] },
      { list: [
        'If the new name is already on the list, the two answers are merged. A merge cannot be undone automatically.',
        'Renaming a farm or payee also renames their payments on **Finances**.',
        'If a delivery was already exported to QuickBooks, change the name there as well.',
        'An archived answer, or one that was never on the list, can also be renamed in past entries.',
      ] },
    ] },
    { id: 'answers-archive', section: 'forms', title: 'Archive, restore or delete an answer', summary: 'Stop offering an answer without changing past entries.', related: ['answers', 'answers-rename', 'answers-meaning'], body: [
      { list: [
        '**Archive**: for an answer no longer in use, such as a farm that has closed. Phones stop offering it and past entries keep it. It moves to **Archived**, where **Restore** returns it to the list.',
        '**Delete**: offered only for an answer that no entry uses.',
        '**In past entries only**: answers that were typed with **Other…** on a phone. Choose **Add to list** to offer one from then on.',
      ] },
      'The last answer of a list that has standard answers cannot be archived. Add another answer first.',
    ] },
    { id: 'answers-meaning', section: 'forms', title: 'Answers the app relies on', summary: 'Answers that carry a meaning, shown with a badge.', related: ['answers', 'answers-archive', 'figures'], body: [
      'Some answers carry a meaning that the dashboard relies on. They are shown with a badge: **Counts as dry**, **Counts as OK**, **Chocolate batch**, **Counts as good** or **On target**.',
      { list: [
        'The answer can be renamed. The meaning stays with it.',
        'The answer cannot be archived.',
        'Entries that used an earlier name still count.',
      ] },
    ] },
    { id: 'phones-update', section: 'forms', title: 'How changes reach phones', summary: 'When a phone receives a change to forms, answers or company details.', related: ['track', 'offline', 'change-log'], body: [
      'A change to a question, an answer or the company\'s details reaches each phone the next time it sends, or within about 10 minutes when it has a connection. **Send and refresh now** in the phone\'s **Settings** applies it immediately.',
      { list: [
        'A phone keeps the latest version it received while it has no connection.',
        'Archiving an answer only stops it being offered. Entries that already use it keep it.',
        'Turning a question off never changes entries already saved.',
        'Every change is recorded in the **Change log**.',
      ] },
    ] },

    /* ------------------------------ Settings ------------------------------ */
    { id: 'branding', section: 'settings', title: 'Company details, logo and support contact', summary: 'The name, logo and contact shown across the product.', related: ['phones-update', 'current-season', 'contact'], body: [
      'Open **Settings**. Each section shows its current values. Choose **Edit** to change a section, then **Save** in the bar at the foot of the page.',
      { list: [
        '**Company name**: shown in the admin site, in the field app, on the sign-in page, in emails and on labels.',
        '**Short name**: optional, up to 12 characters. Used where space is narrow, such as the top bar of a phone.',
        '**Support contact**: the person the field app directs workers to. Select a person, or type a name. Phones show the name only. Replies to emails the product sends go to this person\'s email address; a typed name has no address, so replies are not delivered.',
        '**Logo**: a PNG, JPEG or WebP picture. It is fitted into a square without cropping, and previewed before saving. **Use the standard logo** removes it.',
        '**Work areas**: the names of the work areas, and the **Ships to** place printed on package labels. The switches that turn an area on or off are on Forms: **Work areas on Forms**.',
      ] },
      'The icon on a phone\'s home screen remains the Batchstory icon. A phone shows a new name or logo the next time it refreshes.',
    ] },
    { id: 'current-season', section: 'settings', title: 'Current season', summary: 'The season number that new ferment IDs start from.', related: ['season', 'branding'], body: [
      '**Settings → Current season** is a whole number. New ferment IDs are suggested from it: in season 3 they are 3.1, 3.2 and so on.',
      'Change it at the start of each season, before the first new ferment. Earlier ferments keep their IDs.',
    ] },
    { id: 'defaults', section: 'settings', title: 'Production defaults', summary: 'Target moisture, package weight, pallet size and label copies.', related: ['usual-ranges', 'labels', 'figures', 'batchstory'], body: [
      '**Settings → Production defaults** holds four values the product starts from. Leave a field empty to use the standard value.',
      { list: [
        '**Target moisture**: the range dried beans should reach, for example 6 to 8 %. **Home** and the ferment pages count the days each ferment took to reach it.',
        '**Standard package weight**: the weight the **Pack** form starts at. Each package can still be changed.',
        '**Packages per pallet**: **Ship** counts packages towards this number, for example “24 of 40”. Empty: no count.',
        '**Copies per label**: the labels printed for each package, 1 to 4. A label on the bag and one on the box are 2.',
      ] },
    ] },
    { id: 'usual-ranges', section: 'settings', title: 'Usual ranges', summary: 'The range each reading is expected in; readings outside it are marked Low or High.', related: ['defaults', 'phones-update', 'figures'], body: [
      '**Settings → Usual ranges** holds the usual range of each reading, such as Brix 8 to 25 °Bx. A reading outside its range shows **Low** or **High** on the phone, on the dashboard and on the batch pages. Entries are always saved: a range never blocks one.',
      { list: [
        'Readings are grouped by area: **Fermenting and drying**, **Roasting** and **Making**. A reading whose question is switched off on Forms is not listed.',
        '**Final moisture** follows **Target moisture** in Production defaults; **Target moisture ↑** goes to it.',
        '**Suggested** marks a starting guess (peak centre temperature, days fermenting). Phones do not warn on a suggested range until it is saved: choose **Edit**, type the range (the same numbers, if they are right) or use **Fill from past batches**, and **Save**. The bar at the foot of the page then says what it confirms, for example **Confirms: Peak centre temperature.**',
        '**Changed** marks a range that is not the default.',
      ] },
      { h: 'Changing a range' },
      'Choose **Edit**. Each reading shows two boxes, its default under its name, and **Past batches**: for example **Your last 20: 46 to 51**, the middle 80 % of the last 20 records that have the reading (shown with 8 or more). A blank box means no limit on that side. Then **Save** in the bar at the foot of the page.',
      { list: [
        '**⋯ → Fill from past batches** puts the past figures into the boxes of every reading that has them. Nothing is saved until **Save**. A reading whose past figures are all the same is left as it is, with **Not enough spread in past batches.**',
        '**⋯ → Reset to defaults** puts every reading listed back to its default. A reading whose question is switched off on Forms is not listed, and keeps its range.',
      ] },
      'Each range must be within what the reading can be (for example **Must be within 0 to 40 °Bx.**), and the low end must be below the high end. Changing a range also changes how past readings are marked. Phones get the new ranges the next time they refresh. Each change is recorded in the **Change log**, for example "Usual range · Brix: 8 to 25 (standard) → 14 to 22".',
    ] },
    { id: 'receipt-settings', section: 'settings', title: 'Delivery receipts', summary: 'Whether phones offer a receipt after a delivery, and whether it shows amounts.', related: ['phones-update', 'branding'], body: [
      '**Settings → Delivery receipts** has two switches. Each change is saved with **Save** in the bar at the foot of the page and recorded in the **Change log**.',
      { list: [
        '**Receipt after each delivery**: the phone offers a receipt to show or send to the farmer once a delivery is saved. On unless switched off.',
        '**Show amounts on receipts**: the receipt shows the price and amount typed for that delivery. It never shows a balance or other payments; a farmer\'s balance is on the statement printed from Finances. On unless switched off. Shown only while receipts are on.',
      ] },
      'Phones get a change the next time they refresh.',
    ] },
    { id: 'finance-settings', section: 'settings', title: 'QuickBooks and invoice settings', summary: 'Accounts, formats and invoice details used by Exports and Finances.', related: ['quickbooks', 'quickbooks-desktop', 'invoices'], body: [
      { h: 'QuickBooks' },
      '**Accounting software**, first under **Settings → QuickBooks**: **QuickBooks Desktop** or **QuickBooks Online**. **Exports** then shows only that export; until one is chosen, it shows both.',
      '**Settings → QuickBooks** also sets the names its files use: the expense account, tax code, date format, bill number prefix and currency. Account names must match QuickBooks exactly. This section has its own **Save**.',
      'A delivery keeps the bill number it was exported with, even if the prefix changes later.',
      { h: 'Invoices' },
      '**Settings → Invoices** sets the price per lb, who invoices are from, who they are billed to, the invoice number prefix and the payment terms. The price can be changed on a single invoice when it is made. Phones never receive the price.',
    ] },
    { id: 'change-log', section: 'settings', title: 'Change log', summary: 'Who changed people, answers and settings, and when.', related: ['answers-rename', 'data-safety', 'fixing'], body: [
      '**Change log** in the sidebar lists the most recent changes to people, answers and settings: who made each change, when, and what changed.',
      { list: [
        'A renamed answer can be undone from its row.',
        'Corrections and removals of entries are recorded on the entry itself, on **Entries**.',
        'Changes are recorded under the name of the admin who was signed in.',
      ] },
    ] },

    /* ------------------------------ Data and support ------------------------------ */
    { id: 'data-safety', section: 'data', title: 'How records are protected', summary: 'The safeguards that apply to every entry.', related: ['backups', 'offline', 'needs-a-look', 'privacy'], body: [
      'The company\'s records are kept in one Google Sheet, which is the master record. The following safeguards apply to every entry.',
      { list: [
        '**No entry is lost.** A phone keeps an entry until the server confirms it has been saved.',
        '**No entry is counted twice.** Each entry has a unique ID, and a repeat is ignored.',
        '**No entry is half-saved.** An entry is saved completely or held for review.',
        '**Every entry is logged first.** The original entry is written to a log before anything else happens, and the original entry in that log is never changed or deleted.',
        '**Corrections are traceable.** A correction records who made it, when, and the previous value.',
        '**Removals are recoverable.** Everything removed is first copied word for word.',
        '**IDs are permanent.** A removed ID is never issued again.',
      ] },
      'The field app cannot delete records. Only an admin can remove an entry, on **Entries**.',
    ] },
    { id: 'backups', section: 'data', title: 'Backups', summary: 'Nightly backups, how long they are kept, and keeping a copy.', related: ['exports', 'data-safety', 'contact'], body: [
      'A backup of all records is made every night and kept for 90 days. Backups are stored in Google Drive, in a backups folder named after the company, as a Google Sheet and as an Excel file.',
      { list: [
        '**A copy on demand**: **Exports → Export everything** downloads every record in one file at any time.',
        '**A copy outside Google**: once a month, save an **Export everything** file or the newest Excel backup to a computer or drive.',
        '**Restoring**: contact Batchstory.',
      ] },
      'No backup is sent by email.',
    ] },
    { id: 'offline', section: 'data', title: 'Offline phones and sending', summary: 'How the field app works without a connection.', related: ['phones-update', 'data-safety', 'field-guide'], body: [
      'The field app works without a connection. An entry is saved on the phone and sent automatically when a connection is available.',
      { h: 'On the phone' },
      { list: [
        'The badge at the top reads **All sent**, or how many entries are waiting. Tapping it sends immediately. With no connection, a line under the top bar reads **No connection. Entries are safe on this phone.**',
        '**My entries** shows the status of each entry: **Sent**, **Waiting for signal**, **Kept on this phone**, **Waiting for an update** or **Needs a look**.',
        '**Kept on this phone** means a connection alone will not send the entry, for example because the person\'s link was switched off. Check the person on **People**.',
        '**Waiting for an update** appears for a short time after a new version is released. A paper form typed in on a phone also shows it while the phone cannot yet confirm which version the server has. The entry is sent automatically afterwards.',
        '**My entries → Download a copy** saves everything on the phone as a file.',
      ] },
      'Switching off a person or a device never removes unsent entries from the phone.',
    ] },
    { id: 'privacy', section: 'data', title: 'Privacy and security', summary: 'How links, passwords and financial information are handled.', related: ['money-access', 'signing-in', 'data-safety'], body: [
      { list: [
        '**Links and passwords are not stored in readable form.** A lost link or password cannot be looked up, by an admin or by Batchstory. A new one is issued.',
        '**A link is shown once**, to the admin who created it or in one email.',
        '**PINs are never shown** to anyone.',
        '**Financial information is restricted** to admins and people with **Can see prices and payments**. The server enforces this for every page and device.',
        '**Administrative changes are attributed** to a named, signed-in admin.',
        '**Scanned forms**: when scanning is enabled, the photo of a form is sent to an outside reading service to be read.',
        '**Copies on a computer last a week.** The admin and record pages keep the last data they read, so they open quickly and work for a while with no connection. A copy older than 7 days is deleted. After a week without a connection, connect to load the data again.',
      ] },
      'Keep the sharing of the company\'s Google Sheet restricted. On a shared computer, sign out when finished.',
    ] },
    { id: 'batchstory', section: 'data', title: 'What Batchstory manages', summary: 'Changes made by Batchstory on request, and service status.', related: ['contact', 'backups', 'track'], body: [
      'Some settings are part of how a company\'s records are structured and are not available on these pages. Batchstory makes these changes on request.',
      { list: [
        '**Units**: the weight unit and the temperature scales. **Settings → About** shows the units in use.',
        '**A new question** on a form, or a new list of answers.',
        '**A new work area or stage**, beyond renaming the existing ones.',
        '**Label sizes** other than the three offered.',
        '**The currency** prices are recorded in.',
        '**Scanning** paper forms from a photo.',
        '**Photos** on checks.',
      ] },
      { h: 'Updates and service status' },
      'Batchstory releases updates to the admin site and the field app. No action is needed; phones update when they next have a connection. **Settings → About** shows the current version.',
      'If a company is paused by Batchstory, the pages show a notice. Home and the production pages are not shown, and nothing can be changed. **Finances** can still be viewed, and **Export everything** and the QuickBooks exports remain available. Phones keep new entries and send them when the company is on again.',
      { contact: true },
    ] },
    { id: 'contact', section: 'data', title: 'Contact support', summary: 'Who to ask, and what to include.', related: ['batchstory', 'needs-a-look', 'backups'], body: [
      'People who log entries contact the company\'s **Support contact**, set on **Settings**. The field app shows that name wherever a worker may need assistance.',
      'Admins contact Batchstory for anything these pages do not cover.',
      { h: 'What to include' },
      { list: [
        'The page, and what was expected to happen.',
        'The ID of the ferment, roast, package or batch concerned, if any.',
        'The version shown under **Settings → About**.',
      ] },
      { note: 'Never send a password, a PIN or an invitation link. Batchstory does not ask for them.', tone: 'warn' },
      { contact: true },
    ] },
    { id: 'field-guide', section: 'data', title: 'Help in the field app', summary: 'The topics shown to people who log entries.', related: ['offline', 'field-app', 'branding'], body: [
      'The field app has its own Help, under **Settings → Help**. It is written for the people who log entries and is available without a connection. It covers sending entries, working without a connection, entry status, the delivery receipt, Low and High readings, tasting notes, correcting a mistake, devices, PINs for shared tablets, Dark mode and the laptop layout.',
      'Where a worker needs assistance, the field app names the company\'s **Support contact**.',
    ] },
  ];

  /*
   * The field app's Help (Settings → Help). Audience: the people who log entries. Short sentences, plain words.
   * Never "the Sheet", "Raw log", "script", "key" or "hash".
   */
  var field = [
    { id: 'f-sending', title: 'Sending entries', summary: 'How entries are saved and sent.', body: [
      'A saved entry is kept on this phone and sent automatically when there is a connection.',
      'The badge at the top shows **All sent**, or how many entries are **waiting**. Tap it to send now.',
      'An entry stays on this phone until it has arrived safely. Closing the app does not lose anything.',
    ] },
    { id: 'f-offline', title: 'No connection', summary: 'Everything works without a connection.', body: [
      'The app works with no connection. Open a form, fill it in and save. The entry waits on this phone.',
      'With no connection, a line under the top bar reads **No connection. Entries are safe on this phone.** The badge shows how many entries are **waiting**. The line goes by itself once the entries can be sent.',
      'When there is wifi or signal again, open the app. It sends what is waiting.',
      'A form you started and did not save shows a tag on Home: **2 answers needed**, or **Ready to save** when only Save is left.',
    ] },
    { id: 'f-status', title: 'What the status of an entry means', summary: 'Sent, waiting, kept on this phone, needs a look.', body: [
      'Open **My entries** to see each entry and its status.',
      { list: [
        '**Sent**: the entry has arrived safely.',
        '**Waiting for signal**: it will be sent when there is a connection.',
        '**Waiting for an update**: it will be sent automatically. Nothing to do.',
        '**Kept on this phone**: it cannot be sent yet. Ask {contact}.',
        '**Needs a look**: it arrived, and an admin has to check it. Ask {contact}.',
      ] },
    ] },
    { id: 'f-receipt', title: 'Delivery receipt', summary: 'Show the farmer what was weighed, and send it to them.', body: [
      'After you save **New ferment** or **Add beans**, the phone shows a **Delivery receipt**. Your entry is already safe on this phone.',
      { list: [
        '**Show to farmer**: the receipt fills the screen. Turn the phone round so the farmer can check the weight. **Close** to go back.',
        '**Share**: send it with WhatsApp or Messages. Choose the farmer there. It works with no connection: it goes when there is signal.',
        '**Done**: back to Home.',
      ] },
      'Several deliveries in one box: tap **Show receipt** beside each one.',
      'To show a receipt again, open **My entries**, tap the entry, then **Show receipt**. The receipt number stays the same.',
      'The receipt shows the price and amount you typed for that delivery, or **On your statement**. It never shows what the farmer is owed in total. Ask {contact} for that.',
    ] },
    { id: 'f-readings', title: 'Low or High under a number', summary: 'A reading outside its usual range.', body: [
      'When a number is outside what is usual, the box turns amber and says **Low** or **High**, with the usual range.',
      'Check the reading. If it is right, keep it: at **Save**, tap **Save anyway**. The entry is saved as you typed it. **Go back** returns to the form.',
      'A number that cannot be right says **Outside the allowed range.** Correct it before saving.',
    ] },
    { id: 'f-tasting', title: 'Tasting note', summary: 'Describe first, then score.', body: [
      'First describe the taste: tap the **Flavour words** that fit, and, if they are asked, **Cocoa**, **Acidity**, **Bitterness** and **Astringency**: **Low**, **Medium** or **High**. Then **Is something off?**.',
      'Then **Overall score**: 1 is poor, 10 is perfect. Leave it empty if you would rather not score.',
    ] },
    { id: 'f-wrong', title: 'A mistake in an entry', summary: 'What to do when a sent entry is wrong.', body: [
      'Open **My entries** and tap the entry to see what was saved.',
      'An entry that has been sent cannot be changed on this phone. Ask {contact} to correct it.',
    ] },
    { id: 'f-devices', title: 'Your devices', summary: 'Use up to five devices, and remove a lost one.', body: [
      'Up to five devices can be used: a phone, a tablet, a laptop.',
      { steps: [
        'On a device that already works, open **Settings → Your devices → Add another device**.',
        'Point the new device\'s camera at the code.',
      ] },
      'If a device is lost, choose **⋯ → Not mine any more** on it, on another of your devices, or ask {contact}.',
    ] },
    { id: 'f-pin', title: 'PIN for shared tablets', summary: 'Choose a PIN and take a turn on a shared tablet.', body: [
      'A shared tablet asks who is using it. Tap your name and enter your PIN.',
      'Choose your PIN in **Settings → PIN for shared tablets**. Do not share it.',
      'Tap **Switch** at the top of the tablet when finished. Everything saved is sent under your name.',
      'If the PIN is forgotten, or the tablet asks you to wait, ask {contact}.',
    ] },
    { id: 'f-appearance', title: 'Dark mode', summary: 'Light or dark screen.', body: [
      '**Dark mode** is in **Settings**. The app starts in light mode, which is easier to read outdoors. The choice is kept on this phone.',
    ] },
    { id: 'f-laptop', title: 'On a laptop', summary: 'The wider layout and its shortcuts.', body: [
      'On a wide screen with a mouse, the list of forms stays beside the open form, and **My entries** is a table that can be sorted.',
      '`Ctrl` + `Enter` saves (`⌘` + `Enter` on a Mac). **Save and start another** saves and opens the same form again, empty. `Enter` moves to the next field.',
      'To change the layout, open **Settings → Screen layout** and choose Automatic, Phone or Laptop. The choice is kept for this device only.',
    ] },
  ];

  /* A retired or alternative id → the article that answers it now. help.js redirects (replaceState) before drawing. */
  var aliases = {
    'lists': 'answers', 'answer-choices': 'answers', 'questions': 'track', 'forms': 'track', 'work-areas': 'track',
    'entries': 'fixing', 'needs-review': 'needs-a-look', 'payments': 'finances', 'sales': 'local-sales',
    'qb': 'quickbooks', 'qbo': 'quickbooks', 'qbd': 'quickbooks-desktop', 'report': 'season-report', 'export-everything': 'exports',
    'paper': 'paper-forms', 'invite': 'people', 'roles': 'people', 'devices': 'links', 'lost-phone': 'links', 'pins': 'tablets',
    'company': 'branding', 'logo': 'branding', 'support-contact': 'branding', 'production-defaults': 'defaults',
    'history': 'change-log', 'backup': 'backups', 'offline-phones': 'offline', 'security': 'privacy', 'dark-mode': 'appearance',
    'password': 'signing-in', 'profile': 'signing-in', 'support': 'contact', 'weekly-email': 'backups',
  };

  // `group` (the section's title) is kept for code written before sections.
  var secById = {};
  sections.forEach(function (s) { secById[s.id] = s; });
  articles.forEach(function (a) { a.group = secById[a.section] ? secById[a.section].title : ''; });

  /** The article for an id or an alias, or null. */
  function find(id) {
    id = aliases[id] || id;
    for (var i = 0; i < articles.length; i++) if (articles[i].id === id) return articles[i];
    return null;
  }
  /** One section's articles, in order. */
  function inSection(sectionId) { return articles.filter(function (a) { return a.section === sectionId; }); }

  /** Text with **bold**, `key` and {contact} as nodes, added to `node`. */
  function rich(node, text, mk, o) {
    var doc = node.ownerDocument;
    String(text).replace(/\{contact\}/g, function () { return (o && o.contact) || 'your admin'; }).split('**').forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { node.appendChild(mk('b', '', part)); return; }
      part.split('`').forEach(function (bit, j) {
        if (!bit) return;
        if (j % 2) node.appendChild(mk('kbd', '', bit)); else node.appendChild(doc.createTextNode(bit));
      });
    });
    return node;
  }
  /** All the words of an article as plain text (for search and tests): no stars, no backticks. */
  function plain(article) {
    return [article.title, article.summary || ''].concat(article.body.map(function (b) {
      if (typeof b === 'string') return b;
      return (b.h ? b.h + '.' : '') || b.note || (b.steps || b.list || []).join(' ');
    })).join(' ').replace(/\*\*|`/g, '');
  }

  /** One article's body as page nodes. mk(tag, className, text) makes an element; o: {contact}. */
  function body(article, mk, o) {
    o = o || {};
    return article.body.map(function (b) {
      if (typeof b === 'string') return rich(mk('p', '', ''), b, mk, o);
      if (b.h) return mk(o.h || 'h3', '', b.h); // help.html passes h2 (its title is the h1); the default suits a folded topic
      if (b.note) {
        var box = mk('div', 'notice ' + (b.tone === 'warn' ? 'warn' : 'info'), ''), inner = mk('div', 'notice-body', '');
        inner.appendChild(rich(mk('p', '', ''), b.note, mk, o)); box.appendChild(inner);
        return box;
      }
      if (b.contact) { // help.js turns this into a "Contact Batchstory" button when the company has been given an address; none is kept in these files
        var p = mk('p', 'help-contact', 'Ask your Batchstory contact.'); p.id = 'help-contact'; // one article is on the page at a time, so the id is never repeated
        return p;
      }
      var list = mk(b.steps ? 'ol' : 'ul', '', '');
      (b.steps || b.list).forEach(function (t) { list.appendChild(rich(mk('li', '', ''), t, mk, o)); });
      return list;
    });
  }

  var api = { sections: sections, articles: articles, field: field, aliases: aliases, find: find, inSection: inSection, plain: plain, body: body };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CH_HELP = api;
})(typeof window !== 'undefined' ? window : this);
