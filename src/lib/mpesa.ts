export interface MpesaPaymentResponse {
    conversationId: string;
    transactionId: string;
    status: 'PENDING' | 'SUCCESS' | 'FAILED';
}

/** M-Pesa integration is intentionally disabled until a signed server callback exists. */
export const initiateMpesaPayment = async (
    _phoneNumber: string,
    _amount: number,
    _reference: string
): Promise<MpesaPaymentResponse> => {
    void _phoneNumber;
    void _amount;
    void _reference;
    throw new Error('M-Pesa indisponível: integração segura no servidor ainda não configurada.');
};
