import dotenv from "dotenv";
dotenv.config();
import Stripe from "stripe";
const key= process.env.STRIPE_SECRET_KEY
if(!key){
    throw new Error("stripe key is not set")
}


const stripe : Stripe = new Stripe(key);

export default stripe;