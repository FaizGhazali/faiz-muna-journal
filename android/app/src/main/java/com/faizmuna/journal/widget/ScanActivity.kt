package com.faizmuna.journal.widget

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult

/**
 * Scan a receipt for the journal: Stocky (groceries) or, since 1.0.10, an Income Tax receipt in Ledger
 * (journalscan://scan?for=tax). The destination is only a hint the journal confirms; nothing private is in the link.
 * Older journals ignore it and ask Stocky to read the picture as before. Originally: scan a shop receipt for Stocky. Opened by the journal's "Scan receipt" button (journalscan://scan, through an
 * intent:// link) or the widget's receipt button. Runs Google's ML Kit document scanner (crop, straighten, clean up;
 * no camera permission; one page; a gallery picture works too), then shares the JPEG straight to the installed
 * journal app (its share_target), which reads it at #stocky/scan. If Android can't share to the journal, the user
 * can save the scanned JPEG and open Stocky's receipt picker. Plan: docs/receipt-scan-plan.md.
 */
class ScanActivity : Activity() {
    private var offeringSave = false
    private var dest = "stocky" // where the journal asked for the scan: stocky | tax (an allowlist, never a URL)
    private var scanFile: java.io.File? = null // this scan's own file (ReceiptProvider)

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        dest = (saved?.getString("dest") ?: intent?.data?.getQueryParameter("for"))?.takeIf { it in DESTS } ?: "stocky"
        scanFile = saved?.getString("scanFile")?.let { java.io.File(cacheDir, it) }
        if (saved != null) {
            if (saved.getBoolean("offeringSave")) offerSave()
            return // pending scanner and file picker results arrive in onActivityResult
        }
        val options = GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(true)
            .setPageLimit(1)
            .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
            .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build()
        GmsDocumentScanning.getClient(options).getStartScanIntent(this)
            .addOnSuccessListener { sender ->
                try {
                    startIntentSenderForResult(sender, SCAN, null, 0, 0, 0)
                } catch (e: Exception) {
                    tell("The scanner couldn't open. Try again in a moment.")
                }
            }
            .addOnFailureListener {
                tell("The scanner needs Google Play services, and downloads its parts the first time. Check the internet and try again.")
            }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean("offeringSave", offeringSave)
        outState.putString("dest", dest)
        scanFile?.let { outState.putString("scanFile", it.name) }
    }

    @Deprecated("Plain Activity result API: this app uses no AndroidX.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == SAVE) {
            val destination = if (resultCode == RESULT_OK) data?.data else null
            if (destination == null) offerSave() else saveAndOpen(destination)
            return
        }
        if (requestCode != SCAN) return
        val page = if (resultCode == RESULT_OK) GmsDocumentScanningResult.fromActivityResultIntent(data)?.pages?.firstOrNull() else null
        if (page == null) { finish(); return } // cancelled
        try {
            val f = ReceiptProvider.newFile(this)
            contentResolver.openInputStream(page.imageUri)!!.use { input ->
                f.outputStream().use { input.copyTo(it) }
            }
            scanFile = f
        } catch (e: Exception) {
            tell("The scanned picture couldn't be saved. Try again.")
            return
        }
        send()
    }

    /** Share directly when Android exposes the journal as a share target. */
    private fun send() {
        val f = scanFile ?: return tell("The scanned picture couldn't be found. Try again.")
        val uri = ReceiptProvider.uri(this, f)
        val share = Intent(Intent.ACTION_SEND)
            .setType("image/jpeg")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        share.clipData = ClipData.newRawUri("receipt", uri)
        val pkg = journalPackage()
        if (pkg != null && launch(share.setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))) {
            finish()
            return
        }
        offerSave()
    }

    private fun offerSave(message: String = if (dest == "tax") "Save the scanned picture, then open the receipt in Income Tax, tap Attach file and select the file you saved." else "Save the scanned picture, then tap Choose a picture in Stocky and select the file you saved.") {
        offeringSave = true
        AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("Scan ready")
            .setMessage(message)
            .setPositiveButton(if (dest == "tax") "Save and open Income Tax" else "Save and open Stocky") { _, _ -> pickSaveLocation() }
            .setNegativeButton("Cancel") { _, _ -> finish() }
            .setOnCancelListener { finish() }
            .show()
    }

    @Suppress("DEPRECATION")
    private fun pickSaveLocation() {
        offeringSave = false
        val save = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/jpeg")
            .putExtra(Intent.EXTRA_TITLE, if (dest == "tax") "Tax receipt.jpg" else "Next Move receipt.jpg")
        try {
            startActivityForResult(save, SAVE)
        } catch (_: ActivityNotFoundException) {
            tell("Android couldn't open its file picker to save the scan.")
        }
    }

    private fun saveAndOpen(destination: Uri) {
        val f = scanFile ?: return tell("The scanned picture couldn't be found. Try again.")
        try {
            f.inputStream().use { input ->
                requireNotNull(contentResolver.openOutputStream(destination)).use { output -> input.copyTo(output) }
            }
        } catch (_: Exception) {
            offerSave("The picture couldn't be saved there. Choose another location, such as Downloads.")
            return
        }
        val page = Intent(Intent.ACTION_VIEW, Uri.parse(Api.SITE + if (dest == "tax") "#ledger/tax" else "#stocky/receipts"))
            .addCategory(Intent.CATEGORY_BROWSABLE)
        if (launch(page)) finish()
        else tell(if (dest == "tax") "The picture was saved. Open the receipt in Income Tax, tap Attach file, and select the file you saved." else "The picture was saved. Open Stocky, tap Choose a picture, and select the file you saved.")
    }

    private fun launch(intent: Intent): Boolean = try {
        startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }

    /** The installed journal app: a Chrome WebAPK that opens the journal's site and takes shared pictures. */
    private fun journalPackage(): String? {
        val pm = packageManager
        @Suppress("DEPRECATION")
        val opensSite = pm.queryIntentActivities(
            Intent(Intent.ACTION_VIEW, Uri.parse(Api.SITE)).addCategory(Intent.CATEGORY_BROWSABLE),
            PackageManager.MATCH_DEFAULT_ONLY,
        )
            .map { it.activityInfo.packageName }.filter { it.startsWith("org.chromium.webapk") }.toSet()
        @Suppress("DEPRECATION")
        return pm.queryIntentActivities(Intent(Intent.ACTION_SEND).setType("image/jpeg"), PackageManager.MATCH_DEFAULT_ONLY)
            .map { it.activityInfo.packageName }.firstOrNull { it in opensSite }
    }

    private fun tell(text: String) {
        AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setMessage(text)
            .setPositiveButton("OK") { _, _ -> finish() }
            .setOnCancelListener { finish() }
            .show()
    }

    companion object {
        private const val SCAN = 7
        private const val SAVE = 8
        private val DESTS = setOf("stocky", "tax")
    }
}
