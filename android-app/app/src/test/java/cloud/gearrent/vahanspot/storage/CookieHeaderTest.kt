package cloud.gearrent.vahanspot.storage

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CookieHeaderTest {
    @Test
    fun normalizeKeepsNewestCookieValuesAndRemovesDuplicateHeaderGrowth() {
        val input = "XSRF-TOKEN=old; vahanspot-session=old-session; XSRF-TOKEN=new; vahanspot-session=new-session"

        assertEquals(
            "XSRF-TOKEN=new; vahanspot-session=new-session",
            CookieHeader.normalize(input)
        )
    }

    @Test
    fun recognizesTheConfiguredHyphenatedSanctumSessionCookie() {
        assertTrue(CookieHeader.hasSessionCookie("XSRF-TOKEN=value; vahanspot-session=session"))
    }

    @Test
    fun nativeSanctumHeaderExcludesUnrelatedWebCookies() {
        val input = "analytics=large; XSRF-TOKEN=csrf; vahanspot-session=session; marketing=tracking"

        assertEquals(
            "XSRF-TOKEN=csrf; vahanspot-session=session",
            CookieHeader.sanctumOnly(input)
        )
    }
}
