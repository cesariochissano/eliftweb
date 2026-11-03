export interface EmolaPaymentResponse {
    transactionId: string;
    referenceId: string;
    status: 'PENDING' | 'SUCCESS' | 'FAILED';
}

/** eMola integration is intentionally disabled until a signed server callback exists. */
export const initiateEmolaPayment = async (
    _phoneNumber: string,
    _amount: number,
    _reference: string
): Promise<EmolaPaymentResponse> => {
    void _phoneNumber;
    void _amount;
    void _reference;
    throw new Error('eMola indisponível: integração segura no servidor ainda não configurada.');
};
