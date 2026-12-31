package cloud.gearrent.vahanspot.network.model

import com.google.gson.annotations.SerializedName

data class LocationUploadPayload(
    @SerializedName("latitude")
    val latitude: Double,

    @SerializedName("longitude")
    val longitude: Double,

    @SerializedName("accuracy")
    val accuracy: Float?,

    @SerializedName("observed_at")
    val observedAt: String,

    @SerializedName("speed")
    val speed: Float? = null,

    @SerializedName("bearing")
    val bearing: Float? = null,

    @SerializedName("device_info")
    val deviceInfo: String? = null,

    @SerializedName("altitude")
    val altitude: Double? = null,

    @SerializedName("tracking_session_id")
    val trackingSessionId: String? = null
)

data class LocationApiResponse(
    @SerializedName("sharing_enabled")
    val sharingEnabled: Boolean = false,

    @SerializedName("message")
    val message: String? = null,

    @SerializedName("received_at")
    val receivedAt: String? = null,

    @Transient
    val httpStatus: Int = 0,

    @Transient
    val responseMillis: Long = -1L
)

data class LiveMarker(
    @SerializedName("id")
    val id: String,

    @SerializedName("role")
    val role: String,

    @SerializedName("name")
    val name: String? = null,

    @SerializedName("vehicle_name")
    val vehicleName: String? = null,

    @SerializedName("vehicle_reg_number")
    val vehicleRegNumber: String? = null,

    @SerializedName("vehicle_type")
    val vehicleType: String? = null,

    @SerializedName("latitude")
    val latitude: Double,

    @SerializedName("longitude")
    val longitude: Double,

    @SerializedName("observed_at")
    val observedAt: String,

    @SerializedName("sequence")
    val sequence: Long = 0
)

data class LiveLocationsListResponse(
    @SerializedName("locations")
    val locations: List<LiveMarker> = emptyList()
)

data class LiveMarkerRemoved(
    @SerializedName("id")
    val id: String,

    @SerializedName("sequence")
    val sequence: Long = 0
)

data class UserAccount(
    @SerializedName("id")
    val id: String,

    @SerializedName("name")
    val name: String,

    @SerializedName("email")
    val email: String,

    @SerializedName("role")
    val role: String,

    @SerializedName("vehicle_name")
    val vehicleName: String? = null,

    @SerializedName("vehicle_reg_number")
    val vehicleRegNumber: String? = null,

    @SerializedName("vehicle_type")
    val vehicleType: String? = null,

    @SerializedName("sharing_enabled")
    val sharingEnabled: Boolean = false
)

data class AuthMeResponse(
    @SerializedName("account")
    val account: UserAccount,

    @SerializedName("token")
    val token: String? = null,

    @SerializedName("refresh_token")
    val refreshToken: String? = null,

    @SerializedName("token_type")
    val tokenType: String? = null,

    @SerializedName("expires_at")
    val expiresAt: String? = null
)

data class AuthTokenResponse(
    @SerializedName("account")
    val account: UserAccount,

    @SerializedName("token")
    val token: String,

    @SerializedName("refresh_token")
    val refreshToken: String? = null,

    @SerializedName("token_type")
    val tokenType: String = "Bearer",

    @SerializedName("expires_at")
    val expiresAt: String? = null
)
