<?php
session_start();
header('Content-Type: application/json');
include('db.php');

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
    exit;
}

$loginInput = trim($_POST['UnameOrEmail'] ?? '');
$password   = $_POST['pwd'] ?? '';

if ($loginInput === '' || $password === '') {
    echo json_encode(['ok' => false, 'error' => 'Please enter both username/email and password.']);
    exit;
}

$stmt = $conn->prepare("SELECT id, username, email, role, password_hash FROM users WHERE email = ? OR username = ? LIMIT 1");
$stmt->bind_param("ss", $loginInput, $loginInput);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if ($row && password_verify($password, $row['password_hash'])) {
    $otp = (string) random_int(100000, 999999);

    $_SESSION['2fa_user_id']    = $row['id'];
    $_SESSION['2fa_username']   = $row['username'];
    $_SESSION['2fa_role']       = $row['role'];
    $_SESSION['2fa_otp_hash']   = password_hash($otp, PASSWORD_DEFAULT);
    $_SESSION['2fa_expires_at'] = time() + 300;
    $_SESSION['2fa_attempts']   = 0;

    $to      = $row['email'];
    $subject = "BakeBoard Login Verification Code";
    $message = "Hi {$row['username']},\n\nYour 2FA code is: {$otp}\n\nThis code expires in 5 minutes.";
    $headers = [
        'From'         => 'fernandoinahuazo12@gmail.com',
        'Reply-To'     => 'fernandoinahuazo12@gmail.com',
        'X-Mailer'     => 'PHP/' . phpversion(),
        'Content-Type' => 'text/plain; charset=UTF-8'
    ];

    if (mail($to, $subject, $message, $headers)) {
        echo json_encode(['ok' => true]);
    } else {
        unset($_SESSION['2fa_user_id'], $_SESSION['2fa_username'], $_SESSION['2fa_role'], $_SESSION['2fa_otp_hash'], $_SESSION['2fa_expires_at'], $_SESSION['2fa_attempts']);
        echo json_encode(['ok' => false, 'error' => 'Failed to send 2FA email.']);
    }
} else {
    echo json_encode(['ok' => false, 'error' => 'Invalid account. Please check your details.']);
}
?>