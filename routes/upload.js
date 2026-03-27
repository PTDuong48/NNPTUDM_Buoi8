var express = require("express");
var router = express.Router();
let { uploadImage, uploadExcel } = require('../utils/upload')
let path = require('path')
let exceljs = require('exceljs')
let categoryModel = require('../schemas/categories');
let productModel = require('../schemas/products')
let inventoryModel = require('../schemas/inventories')
let userModel = require('../schemas/users');
let roleModel = require('../schemas/roles');
let mongoose = require('mongoose')
let slugify = require('slugify')
let crypto = require('crypto');
let mailHandler = require('../utils/senMailHandler');

router.post('/one_file', uploadImage.single('file'), function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send({
        filename: req.file.filename,
        path: req.file.path,
        size: req.file.size
    })
})
router.post('/multiple_file', uploadImage.array('files'), function (req, res, next) {
    if (!req.files) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send(req.files.map(f => {
        return {
            filename: f.filename,
            path: f.path,
            size: f.size
        }
    }))
})
router.get('/:filename', function (req, res, next) {
    let pathFile = path.join(__dirname, "../uploads", req.params.filename);
    res.sendFile(pathFile)
})
router.post('/excel', uploadExcel.single('file'), async function (req, res, next) {
    //workbook->worksheet->row/column->cell
    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, "../uploads", req.file.filename);
    await workbook.xlsx.readFile(pathFile)
    let worksheet = workbook.worksheets[0];
    let result = [];
    let categories = await categoryModel.find({});
    let categoriesMap = new Map();
    for (const category of categories) {
        categoriesMap.set(category.name, category._id)
    }
    let products = await productModel.find({});
    let getTitle = products.map(p => p.title);
    let getSku = products.map(p => p.sku)
    for (let row = 2; row <= worksheet.rowCount; row++) {
        let rowErrors = [];
        const cells = worksheet.getRow(row);
        let sku = cells.getCell(1).value;
        let title = cells.getCell(2).value;
        let category = cells.getCell(3).value;//hop le
        let price = Number.parseInt(cells.getCell(4).value);
        let stock = Number.parseInt(cells.getCell(5).value);
        if (price < 0 || isNaN(price)) {
            rowErrors.push("price phai so duong")
        }
        if (stock < 0 || isNaN(stock)) {
            rowErrors.push("stock phai so duong")
        }
        if (!categoriesMap.has(category)) {
            rowErrors.push('category khong hop le')
        }
        if (getTitle.includes(title)) {
            rowErrors.push('title da ton tai')
        }
        if (getSku.includes(sku)) {
            rowErrors.push('sku da ton tai')
        }
        if (rowErrors.length > 0) {
            result.push(rowErrors);
            continue;
        }
        let session = await mongoose.startSession();
        session.startTransaction()
        try {
            let newObj = new productModel({
                sku:sku,
                title: title,
                slug: slugify(title, {
                    replacement: '-', lower: true, locale: 'vi',
                }),
                price: price,
                description: title,
                category: categoriesMap.get(category)
            })
            await newObj.save({ session })
            let newInventory = new inventoryModel({
                product: newObj._id,
                stock: stock
            })
            await newInventory.save({ session })
            await session.commitTransaction();
            await session.endSession()
            await newInventory.populate('product')
            getSku.push(sku);
            getTitle.push(title)
            result.push(newInventory);
        } catch (error) {
            await session.abortTransaction();
            await session.endSession()
            result.push(error.message);
        }
        //khong co loi
    }
    res.send(result)
})

router.post('/excel-user', uploadExcel.single('file'), async function (req, res, next) {
    try {
        let workbook = new exceljs.Workbook();
        let pathFile = path.join(__dirname, "../uploads", req.file.filename);
        await workbook.xlsx.readFile(pathFile);
        let worksheet = workbook.worksheets[0];
        let result = [];
        
        let userRole = await roleModel.findOne({ name: 'user' });
        if (!userRole) {
            // Tự động tạo role user nếu database chưa có
            userRole = new roleModel({
                name: 'user',
                description: 'Người dùng phổ thông'
            });
            await userRole.save();
        }

        let existingUsers = await userModel.find({});
        let existingUsernames = existingUsers.map(u => u.username);
        let existingEmails = existingUsers.map(u => u.email);

        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        for (let row = 2; row <= worksheet.rowCount; row++) {
            let rowErrors = [];
            const cells = worksheet.getRow(row);
            let username = cells.getCell(1).value;
            let email = cells.getCell(2).value;

            if (username && typeof username === 'object') {
                username = username.result !== undefined ? username.result : username.text;
            }
            if (email && typeof email === 'object') {
                email = email.result !== undefined ? email.result : email.text;
            }

            if (!username) rowErrors.push("username is empty");
            if (!email) rowErrors.push("email is empty");
            if (username && existingUsernames.includes(username)) rowErrors.push("username da ton tai");
            if (email && existingEmails.includes(email)) rowErrors.push("email da ton tai");
            
            if (rowErrors.length > 0) {
                result.push({ row, errors: rowErrors });
                continue;
            }

            let password = crypto.randomBytes(8).toString('hex'); // 16 unique random string

            try {
                let newUser = new userModel({
                    username: username,
                    email: email,
                    password: password,
                    role: userRole._id
                });
                await newUser.save();
                
                existingUsernames.push(username);
                existingEmails.push(email);
                let populatedUser = await userModel.findById(newUser._id).populate({
                    path: 'role',
                    select: 'name'
                });

                // Gửi email chứa thông tin đăng nhập cho người dùng
                try {
                    await mailHandler.sendCredentialMail(email, username, password);
                    await delay(1500); // Tăng nghỉ lên 1.5s cho chắc chắn tuyệt đối (Mailtrap free rất chậm)
                } catch (mailError) {
                    console.error("Lỗi gửi mail: ", mailError);
                }

                result.push(populatedUser);
            } catch (error) {
                result.push({ row, error: error.message });
            }
        }
        res.send(result);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});



module.exports = router;