const nodemailer = require("nodemailer");

// Create a transporter using Ethereal test credentials.
// For production, replace with your actual SMTP server details.
const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 25,
    secure: false, // Use true for port 465, false for port 587
    auth: {
        user: "961e9a27e27870",
        pass: "2e01c914163c9c",
    },
});
//http://localhost:3000/api/v1/auth/resetpassword/a87edf6812f235e997c7b751422e6b2f5cd95aa994c55ebeeb931ca67214d645

// Send an email using async/await;
module.exports = {
    sendMail: async function (to,url) {
        const info = await transporter.sendMail({
            from: 'admin@hehehe.com',
            to: to,
            subject: "reset pass",
            text: "click vo day de doi pass", // Plain-text version of the message
            html: "click vo <a href="+url+">day</a> de doi pass", // HTML version of the message
        });
    },
    sendCredentialMail: async function (to, username, password) {
        const info = await transporter.sendMail({
            from: '"Admin" <admin@hehehe.com>',
            to: to,
            subject: "Tài khoản của bạn đã được tạo",
            text: `Chào ${username}, tài khoản của bạn đã được tạo thành công. Mật khẩu của bạn là: ${password}`,
            html: `<p>Chào <b>${username}</b>,</p><p>Tài khoản của bạn đã được tạo thành công.</p><p>Mật khẩu đăng nhập của bạn là: <b>${password}</b></p><p>Vui lòng đăng nhập và đổi mật khẩu.</p>`,
        });
    }
}