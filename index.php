<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#173c34" />
    <title>VahanSpot | Choose Login</title>
    <style>
      :root {
        font-family: "Segoe UI", Arial, sans-serif;
        color: #173c34;
        background: #edf2ee;
      }

      * {
        box-sizing: border-box;
      }

      body {
        min-height: 100vh;
        margin: 0;
        display: grid;
        place-items: center;
        padding: 24px;
        background:
          radial-gradient(circle at 15% 15%, rgba(210, 96, 64, .16), transparent 28rem),
          linear-gradient(135deg, #f6f8f5, #dfe8e2);
      }

      main {
        width: min(760px, 100%);
        text-align: center;
      }

      .brand {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 18px;
        font-size: 14px;
        font-weight: 800;
        letter-spacing: .12em;
      }

      .brand-mark {
        width: 38px;
        height: 38px;
        display: grid;
        place-items: center;
        border-radius: 8px;
        color: white;
        background: #173c34;
      }

      h1 {
        max-width: 620px;
        margin: 0 auto 12px;
        font-size: clamp(34px, 7vw, 58px);
        line-height: 1.02;
      }

      .intro {
        max-width: 560px;
        margin: 0 auto 34px;
        color: #607169;
        font-size: 17px;
        line-height: 1.6;
      }

      .login-options {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
      }

      .login-card {
        min-height: 190px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 14px;
        padding: 24px;
        border: 1px solid #d2ddd6;
        border-radius: 12px;
        color: #173c34;
        background: rgba(251, 253, 250, .96);
        box-shadow: 0 14px 40px rgba(30, 55, 46, .12);
        text-decoration: none;
        transition: transform .16s ease, box-shadow .16s ease;
      }

      .login-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 18px 46px rgba(30, 55, 46, .18);
      }

      .login-card:focus-visible {
        outline: 3px solid #dc7655;
        outline-offset: 4px;
      }

      .login-card strong {
        font-size: 22px;
      }

      .login-card span {
        color: #687a72;
        font-size: 14px;
      }

      @media (max-width: 600px) {
        .login-options {
          grid-template-columns: 1fr;
        }

        .login-card {
          min-height: 150px;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <div class="brand"><span class="brand-mark" aria-hidden="true">V</span> VAHANSPOT</div>
      <h1>Choose how you use VahanSpot</h1>
      <p class="intro">Sign in to view and share live locations with the VahanSpot community.</p>
      <nav class="login-options" aria-label="Login options">
        <a class="login-card" href="http://localhost:5173/?login=user">
          <strong>User login</strong>
          <span>Find and share locations as a user</span>
        </a>
        <a class="login-card" href="http://localhost:5173/?login=driver">
          <strong>Driver login</strong>
          <span>Share live location as a driver</span>
        </a>
      </nav>
    </main>
  </body>
</html>
