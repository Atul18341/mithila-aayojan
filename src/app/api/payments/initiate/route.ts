// src/app/api/payments/initiate/route.ts
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { orderId, amount, customerName, email, phone, preferredGateway } = await request.json();
    
    // Choose gateway based on preference or system load (default to cashfree)
    const gateway = preferredGateway || 'cashfree';

    if (gateway === 'cashfree') {
      // --- Cashfree Orchestration Branch ---
      const response = await fetch('https://sandbox.cashfree.com/pg/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-id': process.env.CASHFREE_APP_ID || '',
          'x-client-secret': process.env.CASHFREE_SECRET_KEY || '',
          'x-api-version': '2022-09-01',
        },
        body: JSON.stringify({
          order_id: orderId,
          order_amount: amount,
          order_currency: 'INR',
          customer_details: {
            customer_id: phone || 'CUST_01',
            customer_name: customerName,
            customer_email: email,
            customer_phone: phone,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Cashfree gateway error');

      return NextResponse.json({
        success: true,
        gateway: 'cashfree',
        paymentSessionId: data.payment_session_id,
        orderId: data.order_id,
      });

    } else if (gateway === 'razorpay') {
      // --- Razorpay Orchestration Branch ---
      // Requires: npm install razorpay
      const Razorpay = require('razorpay');
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      });

      const options = {
        amount: Math.round(amount * 100), // Razorpay expects currency subunits (paise)
        currency: 'INR',
        receipt: orderId,
      };

      const order = await razorpay.orders.create(options);

      return NextResponse.json({
        success: true,
        gateway: 'razorpay',
        orderId: order.id,
        amount: order.amount,
        keyId: process.env.RAZORPAY_KEY_ID,
      });
    }

    throw new Error('Invalid payment gateway specified.');
  } catch (err: any) {
    console.error('Payment Orchestration Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}