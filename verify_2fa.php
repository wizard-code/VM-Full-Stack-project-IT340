<?php
session_start();
header('Content-Type: application/json');

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
    exit;
}

if (!isset($_SESSION['2fa_user_id'], $_SESSION['2fa_otp_hash'], $_SESSION['2fa_expires_at'])) {
    echo json_encode(['ok' => false, 'reset' => true, 'error' => 'No active 2FA session. Please log in again.']);
    exit;
}

if ($_SESSION['2fa_attempts'] >= 5) {
    unset($_SESSION['2fa_user_id'], $_SESSION['2fa_username'], $_SESSION['2fa_role'], $_SESSION['2fa_otp_hash'], $_SESSION['2fa_expires_at'], $_SESSION['2fa_attempts']);
    echo json_encode(['ok' => false, 'reset' => true, 'error' => 'Too many failed attempts. Please log in again.']);
    exit;
}

if (time() > $_SESSION['2fa_expires_at']) {
    unset($_SESSION['2fa_user_id'], $_SESSION['2fa_username'], $_SESSION['2fa_role'], $_SESSION['2fa_otp_hash'], $_SESSION['2fa_expires_at'], $_SESSION['2fa_attempts']);
    echo json_encode(['ok' => false, 'reset' => true, 'error' => 'Code expired. Please log in again.']);
    exit;
}

$submittedOtp = trim($_POST['otp'] ?? '');

if (password_verify($submittedOtp, $_SESSION['2fa_otp_hash'])) {
    session_regenerate_id(true);
    $_SESSION['user_id']  = $_SESSION['2fa_user_id'];
    $_SESSION['username'] = $_SESSION['2fa_username'];
    $_SESSION['role']     = $_SESSION['2fa_role'];

    unset($_SESSION['2fa_user_id'], $_SESSION['2fa_username'], $_SESSION['2fa_role'], $_SESSION['2fa_otp_hash'], $_SESSION['2fa_expires_at'], $_SESSION['2fa_attempts']);

    echo json_encode(['ok' => true]);
} else {
    $_SESSION['2fa_attempts']++;
    $remaining = 5 - $_SESSION['2fa_attempts'];
    echo json_encode(['ok' => false, 'error' => "Invalid code. {$remaining} attempt(s) remaining."]);
}
?>