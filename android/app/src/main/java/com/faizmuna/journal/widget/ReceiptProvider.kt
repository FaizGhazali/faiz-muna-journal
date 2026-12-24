package com.faizmuna.journal.widget

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/**
 * Hands scanned receipts (JPEGs in the app's cache, one file per scan since 1.0.10, so a second quick scan never
 * replaces the first before the journal has read it) to the journal app, read-only and only to the app each was shared
 * with (FLAG_GRANT_READ_URI_PERMISSION). Only names this app made (scan-<digits>.jpg) are served. Scans older than a
 * day are cleared when a new one is made. A tiny stand-in for AndroidX's FileProvider, so the app's own code still
 * uses no AndroidX.
 */
class ReceiptProvider : ContentProvider() {
    companion object {
        private val NAME_RE = Regex("^scan-[0-9]{1,20}\\.jpg$")
        private const val KEEP_MS = 24L * 60 * 60 * 1000

        /** A new file for one scan; older scans past a day are removed first. */
        fun newFile(ctx: Context): File {
            val now = System.currentTimeMillis()
            ctx.cacheDir.listFiles()?.forEach { f ->
                if ((NAME_RE.matches(f.name) || f.name == "receipt.jpg") && now - f.lastModified() > KEEP_MS) f.delete()
            }
            return File(ctx.cacheDir, "scan-$now.jpg")
        }
        fun uri(ctx: Context, f: File): Uri = Uri.parse("content://${ctx.packageName}.receipt/${f.name}")
        private fun fileFor(ctx: Context, uri: Uri): File? {
            val name = uri.lastPathSegment ?: return null
            if (!NAME_RE.matches(name)) return null
            return File(ctx.cacheDir, name).takeIf { it.exists() }
        }
    }

    override fun onCreate() = true
    override fun getType(uri: Uri) = "image/jpeg"

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val f = fileFor(context!!, uri)
        if (f == null || mode != "r") throw FileNotFoundException()
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    // Name and size, for apps that ask before reading.
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, sort: String?): Cursor {
        val f = fileFor(context!!, uri) ?: throw FileNotFoundException()
        val c = MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE))
        c.addRow(arrayOf<Any>(f.name, f.length()))
        return c
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException()
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?) = 0
    override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0
}
