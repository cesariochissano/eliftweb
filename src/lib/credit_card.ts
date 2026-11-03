export interface CardPaymentDetails {
    cardNumber: string;
    expiry: string;
    cvc: string;
    holderName: string;
}

export interface CardPaymentResponse {
    transactionId: string;
    authCode: string;
    status: 'SUCCESS' | 'FAILED' | 'REQUIRES_ACTION';
}

/** Card payments must use a provider-hosted/tokenized flow; raw card data is never handled here. */
export const processCardPayment = async (
    _cardDetails: CardPaymentDetails,
    _amount: number
): Promise<CardPaymentResponse> => {
    void _cardDetails;
    void _amount;
    throw new Error('Cartão indisponível: integração tokenizada no servidor ainda não configurada.');
};
