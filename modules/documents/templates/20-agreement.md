title: Services agreement
for: client
when: won
number: yes
note: Agree the work on a call before you send this.
field party: Their legal name | client.legal_name, same, client.name
field contact: Who we talk to | deal.contact
field tax: ID or tax number | same | theirs
field address: Address | same | theirs
field role: Service | deal.title
field fee: Monthly fee | deal.amount
field start: Start date | deal.start | date
field duties: What we do, one per line | | long
field nda: Date of the NDA | signed.nda | date, optional
field special: Special terms | = None | long
---
> An example written for the demo. It is not legal advice: use your own text.

### The order

| | |
|---|---|
| Client | {{party}} |
| Contact | {{contact}} |
| Address | {{address}} |
| ID or tax number | {{tax}} |
| Service | {{role}} |
| Monthly fee | {{fee}} |
| Start date | {{start}} |
| NDA signed on | {{nda}} |
| Special terms | {{special}} |

### What we do
{{duties}}

### 1. The fee
The fee is flat for the work above and is paid in advance each month. A part month is charged by its days.

### 2. When the work grows
New work or much more of it needs a written yes from both of us, with its price, before it starts.

### 3. Ending it
Either of us can end this with 60 days' notice in writing.
