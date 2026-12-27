# Template V2 setup and JSON format

The repository now supports structured template fields and stores template definitions in `Template_Sections` and `Template_Fields`. The proposal seed JSON is intentionally not bundled: import the JSON you prepare from the Super Admin page.

## Safe update order

1. Replace the changed repository files from the patch, including `templates/proposal-class-meeting-osim-template.docx`. Do not reset or replace the live spreadsheet.
2. In Apps Script, verify `DB_SPREADSHEET_ID` in **Project Settings → Script Properties** points to the Ruang Sekretaris OSIM spreadsheet, not the Ruang OSIM authentication database.
3. Update `Code.gs`, save, then run `migrateTemplateV2()` and `migrateAdminFileTrash()` once from the Apps Script editor. These additive migrations create missing sheets/headers and retain existing rows. Do not run `setupDatabase()` for this update.
4. Deploy the Apps Script Web App as a new version. Keep the existing `/exec` URL if the deployment is updated in place.
5. Keep `DOC_API_URL` pointed at that Web App. No frontend code change is needed for the template-based export.
6. Sign in as Super Admin, open **Super Admin → Impor format baru**, and select the proposal V2 JSON. Re-importing the same `template_id` updates the rows instead of appending duplicate sections or fields.
7. Test a new V2 draft, save/reopen it, then export Google Docs and PDF/DOCX. The first proposal export imports the repository's sanitized DOCX template into the Drive folder `00 - Template Dokumen`; later exports copy that Google Docs master and fill its placeholders. PDF and DOCX are exported from that same generated Google Doc. Verify an existing legacy draft still opens and exports.
8. In **Pustaka Aset**, choose placement checkboxes per image. Verify the sidebar and login use the same selected logo. In **Super Admin → File & dokumen**, confirm the app-folder list, move a test file to Drive Trash, then restore it to its original folder.

Do not run the migration until the spreadsheet ID has been checked manually. This source patch cannot inspect the live Apps Script property or deploy the Web App.

## JSON contract

The root object needs `template_id`, `name`, `doc_type`, `version`, `schema_version`, and `sections`. Each section has a stable `key`, `title`, and `fields` array. Fields accept `key`, `label`, `input_type`, `default_value`, `is_editable`, `is_required`, `options`, and optional `config`/`columns`/`item_fields`.

```json
{
  "template_id": "proposal-osim-man1mesuji-v2",
  "name": "Proposal OSIM MAN 1 Mesuji V2",
  "doc_type": "proposal",
  "version": "2.0",
  "schema_version": 2,
  "sections": [
    {
      "key": "goals",
      "title": "II. Tujuan dan Tema Kegiatan",
      "fields": [
        {
          "key": "goals",
          "label": "Tujuan",
          "input_type": "repeater",
          "is_editable": true,
          "item_fields": [
            {"key": "title", "label": "Judul tujuan"},
            {"key": "description", "label": "Penjelasan"}
          ],
          "default_value": []
        }
      ]
    },
    {
      "key": "budget",
      "title": "V. Rencana Anggaran Biaya",
      "fields": [
        {
          "key": "budget_rows",
          "label": "Rincian RAB",
          "input_type": "budget_repeater",
          "is_editable": true,
          "default_value": [
            {"group": "Lomba Voli", "item": "Juara 1", "amount": 40000}
          ]
        }
      ]
    }
  ]
}
```

Supported field inputs: `text`, `textarea`, `number`, `select`, `asset`, `repeater`, and `budget_repeater`. Set `is_editable` to `false` for permanent text; only Super Admin can import or change a template schema. Repeater values are saved with the document. Budget amounts are numbers; subtotal and total are calculated from the `budget_rows` list, with Rupiah formatting at display/export time.

The proposal DOCX template is included in the repository with personal names and NIP values replaced by placeholders; those values are filled from the saved document. Its font declarations are set to Garamond. The selected cover logo replaces only the marked cover image; the letterhead logo remains fixed from the template. Google Drive downloads and converts the master DOCX to Google Docs on the first export, so visually verify the first generated Google Doc and PDF before using them officially; Google Docs conversion may differ slightly from Microsoft Word. The imported master ID is cached in Apps Script Script Property `PROPOSAL_TEMPLATE_DOC_ID`. To intentionally refresh the master after changing the DOCX, update the DOCX blob URL in `Code.gs`, remove that property, and perform a proposal export again. Do not edit the cached master unless the repository template is updated too.

The template retains the sample's fixed table capacities: 4 competition rows, 10 committee rows (up to the existing name lines in each row), 7 RAB groups with the line capacities in the sample, 7 goals, 4 kop lines, 2 opening paragraphs, and 3 closing paragraphs. Exports stop with a clear error rather than silently dropping content that exceeds those capacities.

Brand logo uploads accept PNG, JPEG, and SVG. SVG files are rasterized to PNG in the browser before upload so Google Docs can embed them reliably; the original SVG is not retained by the asset library. Website assets are resized to at most 1,200 px on the longest edge. JPEG uploads are recompressed (starting at quality 84%) and transparent PNG logos remain PNG. The asset-library preview uses contain-fit so the full logo stays visible.

The Super Admin file page only traverses the application's known Drive folders. Its delete action moves files to Drive Trash rather than permanently deleting them; restoring a linked document also restores its previous status. Verify the spreadsheet property before running `migrateAdminFileTrash()`, then redeploy `Code.gs` before using the page.
