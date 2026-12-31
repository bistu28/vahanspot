package cloud.gearrent.vahanspot.storage

import android.content.Context
import android.util.Log
import androidx.room.Dao
import androidx.room.ColumnInfo
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Entity(
    tableName = "queued_locations",
    indices = [
        Index(value = ["created_at"], name = "idx_queued_created"),
        Index(value = ["owner_id", "created_at"], name = "idx_queued_owner_created"),
    ]
)
data class QueuedLocation(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,
    val latitude: Double,
    val longitude: Double,
    val accuracy: Float?,
    val speed: Float?,
    val bearing: Float?,
    val altitude: Double?,
    @ColumnInfo(name = "observed_at") val observedAt: String,
    @ColumnInfo(name = "created_at") val createdAt: Long = System.currentTimeMillis(),
    @ColumnInfo(name = "retry_count", defaultValue = "0") val retryCount: Int? = 0,
    @ColumnInfo(name = "owner_id", defaultValue = "''") val ownerId: String = "",
    @ColumnInfo(name = "tracking_session_id", defaultValue = "''") val trackingSessionId: String = "",
)

@Dao
interface QueuedLocationDao {
    @Insert
    fun insert(location: QueuedLocation): Long

    @Query("DELETE FROM queued_locations WHERE owner_id = :ownerId")
    fun deleteForOwner(ownerId: String)

    @Query("DELETE FROM queued_locations WHERE owner_id = :ownerId AND id != (SELECT id FROM queued_locations WHERE owner_id = :ownerId ORDER BY created_at DESC, id DESC LIMIT 1)")
    fun coalesceToLatest(ownerId: String)

    @Transaction
    fun replaceLatest(location: QueuedLocation): Long {
        deleteForOwner(location.ownerId)
        return insert(location)
    }

    @Query("SELECT COUNT(*) FROM queued_locations")
    fun count(): Int

    @Query("SELECT * FROM queued_locations WHERE owner_id = :ownerId ORDER BY created_at ASC LIMIT :limit")
    fun peekBatch(limit: Int, ownerId: String): List<QueuedLocation>

    @Query("DELETE FROM queued_locations WHERE id IN (:ids)")
    fun remove(ids: List<Long>)

    @Query("UPDATE queued_locations SET retry_count = COALESCE(retry_count, 0) + 1 WHERE id IN (:ids)")
    fun incrementRetry(ids: List<Long>)

    @Query("DELETE FROM queued_locations WHERE created_at < :threshold")
    fun pruneExpired(threshold: Long)

    @Query("DELETE FROM queued_locations WHERE owner_id != :ownerId")
    fun deleteNotOwnedBy(ownerId: String)

    @Query("DELETE FROM queued_locations")
    fun clear()
}

@Database(entities = [QueuedLocation::class], version = 3, exportSchema = false)
abstract class RoomLocationDatabase : RoomDatabase() {
    abstract fun queuedLocationDao(): QueuedLocationDao

    companion object {
        internal const val DATABASE_NAME = "vahanspot_location_queue.db"

        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE queued_locations ADD COLUMN owner_id TEXT NOT NULL DEFAULT ''")
                db.execSQL("CREATE INDEX IF NOT EXISTS idx_queued_owner_created ON queued_locations(owner_id, created_at)")
            }
        }

        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE queued_locations ADD COLUMN tracking_session_id TEXT NOT NULL DEFAULT ''")
            }
        }
    }
}

/** Thin adapter preserves the service's queue API while Room owns persistence and migration. */
class LocationQueueDatabase(context: Context) {
    private val database = Room.databaseBuilder(
        context.applicationContext,
        RoomLocationDatabase::class.java,
        RoomLocationDatabase.DATABASE_NAME
    ).addMigrations(RoomLocationDatabase.MIGRATION_1_2, RoomLocationDatabase.MIGRATION_2_3).build()
    private val dao = database.queuedLocationDao()

    fun enqueue(location: QueuedLocation): Long = try {
        // Offline tracking needs only the newest fix. Historical coordinates are neither
        // useful for the current-marker API nor safe to replay as a movement trail.
        dao.replaceLatest(location)
    } catch (e: Exception) {
        Log.e(TAG, "Failed to enqueue location", e)
        -1L
    }

    fun peekBatch(limit: Int = 20, ownerId: String): List<QueuedLocation> = try {
        dao.peekBatch(limit, ownerId)
    } catch (e: Exception) {
        Log.e(TAG, "Failed to read queued locations", e)
        emptyList()
    }

    fun remove(ids: List<Long>) {
        if (ids.isEmpty()) return
        runCatching { dao.remove(ids) }.onFailure { Log.e(TAG, "Failed to remove queued locations", it) }
    }

    fun incrementRetry(ids: List<Long>) {
        if (ids.isEmpty()) return
        runCatching { dao.incrementRetry(ids) }.onFailure { Log.e(TAG, "Failed to update queue retry counts", it) }
    }

    fun getQueueSize(): Int = runCatching { dao.count() }.getOrDefault(0)

    fun pruneExpired(maxAgeMillis: Long = 24 * 60 * 60 * 1000L) {
        runCatching { dao.pruneExpired(System.currentTimeMillis() - maxAgeMillis) }
            .onFailure { Log.e(TAG, "Failed to prune expired locations", it) }
    }

    fun deleteNotOwnedBy(ownerId: String) {
        runCatching { dao.deleteNotOwnedBy(ownerId) }
            .onFailure { Log.e(TAG, "Failed to clear another account's queued locations", it) }
    }

    fun coalesceToLatest(ownerId: String) {
        runCatching { dao.coalesceToLatest(ownerId) }
            .onFailure { Log.e(TAG, "Failed to coalesce pending locations", it) }
    }

    fun clear() {
        runCatching { dao.clear() }.onFailure { Log.e(TAG, "Failed to clear location queue", it) }
    }

    fun close() = database.close()

    companion object {
        private const val TAG = "LocationQueueDb"
    }
}
